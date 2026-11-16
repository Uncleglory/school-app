import json
import os
import sys
import unittest
from types import SimpleNamespace

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

from glory_cli import ApiError  # noqa: E402
from glory_cli import agent  # noqa: E402


class FakeFetch:
    def __init__(self, data=None, error=None):
        self.calls = []
        self.data = {"items": []} if data is None else data
        self.error = error

    def __call__(self, path, params):
        self.calls.append((path, params))
        if self.error:
            raise self.error
        return self.data


class ToolDefinitionTests(unittest.TestCase):
    def test_every_tool_has_a_route_and_schema(self):
        names = {tool["name"] for tool in agent.TOOLS}
        self.assertEqual(names, set(agent.TOOL_NAMES))
        for tool in agent.TOOLS:
            self.assertEqual(tool["input_schema"]["type"], "object")
            self.assertFalse(tool["input_schema"]["additionalProperties"])

    def test_only_read_tools_exist(self):
        for name in agent.TOOL_NAMES:
            self.assertRegex(name, r"^(list|search|get)_")
        for banned in ("create", "update", "delete", "send", "publish", "record", "mark", "import", "replace", "shell", "sql"):
            self.assertFalse(any(banned in name for name in agent.TOOL_NAMES), banned)

    def test_all_routes_are_under_the_read_only_api(self):
        fetch = FakeFetch()
        for name in agent.TOOL_NAMES:
            args = {"exam_id": "abc"} if name == "list_exam_papers" else {}
            _, is_error = agent.run_tool(name, args, fetch)
            self.assertFalse(is_error, name)
        self.assertEqual(len(fetch.calls), len(agent.TOOL_NAMES))


class RunToolTests(unittest.TestCase):
    def test_unknown_tool_is_rejected(self):
        fetch = FakeFetch()
        text, is_error = agent.run_tool("record_payment", {"amount": 1}, fetch)
        self.assertTrue(is_error)
        self.assertEqual(fetch.calls, [])

    def test_bad_arguments_never_reach_the_api(self):
        fetch = FakeFetch()
        bad = [
            ("search_students", {"q": "a" * 101}),
            ("search_students", {"q": 5}),
            ("search_students", {"page_size": 51}),
            ("search_students", {"page_size": 0}),
            ("search_students", {"page": 0}),
            ("search_students", {"page": True}),
            ("search_students", {"password": "x"}),
            ("list_exam_papers", {}),
            ("list_exam_papers", {"exam_id": "  "}),
            ("search_students", "not an object"),
        ]
        for name, args in bad:
            _, is_error = agent.run_tool(name, args, fetch)
            self.assertTrue(is_error, (name, args))
        self.assertEqual(fetch.calls, [])

    def test_parameters_are_mapped_and_bounded(self):
        fetch = FakeFetch({"students": []})
        text, is_error = agent.run_tool(
            "search_students", {"q": "Ade", "class_id": "c1", "status": "ACTIVE", "page_size": 10}, fetch)
        self.assertFalse(is_error)
        self.assertEqual(fetch.calls[0][0], "students")
        self.assertEqual(fetch.calls[0][1], {"page": 1, "pageSize": 10, "q": "Ade", "classId": "c1", "status": "ACTIVE"})

    def test_exam_id_is_url_encoded(self):
        fetch = FakeFetch()
        agent.run_tool("list_exam_papers", {"exam_id": "../../etc/passwd"}, fetch)
        self.assertEqual(fetch.calls[0][0], "exams/..%2F..%2Fetc%2Fpasswd/papers")

    def test_attendance_dates_map_to_from_and_to(self):
        fetch = FakeFetch()
        agent.run_tool("get_attendance", {"date_from": "2026-11-01", "date_to": "2026-11-15"}, fetch)
        self.assertEqual(fetch.calls[0][1]["from"], "2026-11-01")
        self.assertEqual(fetch.calls[0][1]["to"], "2026-11-15")

    def test_api_errors_become_tool_errors(self):
        text, is_error = agent.run_tool("list_classes", {}, FakeFetch(error=ApiError("You are not permitted.", 403)))
        self.assertTrue(is_error)
        self.assertIn("not permitted", text)

    def test_not_signed_in_becomes_tool_error(self):
        text, is_error = agent.run_tool("list_classes", {}, FakeFetch(error=RuntimeError("Not signed in. Run 'glory auth' first.")))
        self.assertTrue(is_error)
        self.assertIn("glory auth", text)

    def test_large_results_are_truncated(self):
        big = {"rows": ["x" * 1000 for _ in range(100)]}
        text, is_error = agent.run_tool("list_classes", {}, FakeFetch(big))
        self.assertFalse(is_error)
        self.assertLessEqual(len(text), agent.MAX_RESULT_CHARS + 100)
        self.assertIn("truncated", text)


def _text(value):
    return SimpleNamespace(type="text", text=value)


def _tool_use(tool_id, name, tool_input):
    return SimpleNamespace(type="tool_use", id=tool_id, name=name, input=tool_input)


class FakeClient:
    def __init__(self, responses):
        self.responses = list(responses)
        self.requests = []
        self.messages = SimpleNamespace(create=self._create)

    def _create(self, **kwargs):
        self.requests.append(json.loads(json.dumps({k: v for k, v in kwargs.items() if k != "messages"})))
        self.requests[-1]["message_count"] = len(kwargs["messages"])
        self.last_messages = kwargs["messages"]
        return self.responses.pop(0)


class AgentLoopTests(unittest.TestCase):
    def test_plain_answer_without_tools(self):
        client = FakeClient([SimpleNamespace(stop_reason="end_turn", content=[_text("Hello.")])])
        self.assertEqual(agent.run_agent("Hi", client, fetch=FakeFetch()), "Hello.")

    def test_tool_round_trip(self):
        fetch = FakeFetch({"total": 3})
        client = FakeClient([
            SimpleNamespace(stop_reason="tool_use", content=[_text("Checking."), _tool_use("t1", "list_classes", {})]),
            SimpleNamespace(stop_reason="end_turn", content=[_text("There are 3 classes.")]),
        ])
        answer = agent.run_agent("How many classes?", client, fetch=fetch)
        self.assertEqual(answer, "There are 3 classes.")
        self.assertEqual(len(fetch.calls), 1)
        result_message = client.last_messages[-1]
        self.assertEqual(result_message["role"], "user")
        block = result_message["content"][0]
        self.assertEqual(block["type"], "tool_result")
        self.assertEqual(block["tool_use_id"], "t1")
        self.assertNotIn("is_error", block)

    def test_requests_use_only_read_tools_and_the_system_prompt(self):
        client = FakeClient([SimpleNamespace(stop_reason="end_turn", content=[_text("ok")])])
        agent.run_agent("Hi", client, fetch=FakeFetch())
        request = client.requests[0]
        self.assertEqual({t["name"] for t in request["tools"]}, set(agent.TOOL_NAMES))
        self.assertIn("READ-ONLY", request["system"])

    def test_unknown_tool_call_is_reported_as_error_not_executed(self):
        fetch = FakeFetch()
        client = FakeClient([
            SimpleNamespace(stop_reason="tool_use", content=[_tool_use("t1", "record_payment", {"amount": 5})]),
            SimpleNamespace(stop_reason="end_turn", content=[_text("I cannot do that.")]),
        ])
        agent.run_agent("Record a payment", client, fetch=fetch)
        self.assertEqual(fetch.calls, [])
        self.assertTrue(client.last_messages[-1]["content"][0]["is_error"])

    def test_loop_stops_after_max_turns(self):
        looping = [SimpleNamespace(stop_reason="tool_use", content=[_tool_use(f"t{i}", "list_classes", {})]) for i in range(3)]
        client = FakeClient(looping)
        answer = agent.run_agent("Loop", client, fetch=FakeFetch(), max_turns=3)
        self.assertIn("could not finish", answer)


if __name__ == "__main__":
    unittest.main()
