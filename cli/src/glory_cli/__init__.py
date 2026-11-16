from __future__ import annotations

import argparse
import getpass
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from urllib.request import HTTPRedirectHandler
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _config_path() -> Path:
    if os.name == "nt":
        root = Path(os.environ.get("APPDATA", Path.home()))
        return root / "GlorySchools" / "config.json"
    return Path.home() / ".config" / "glory-schools" / "config.json"


def _save_config(base_url: str, token: str) -> None:
    path = _config_path()
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    try:
        os.chmod(path.parent, 0o700)
    except OSError:
        pass
    payload = json.dumps({"base_url": base_url.rstrip("/"), "token": token})
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(payload)
            handle.write("\n")
    finally:
        try:
            os.chmod(path, 0o600)
        except OSError:
            pass


def _load_config() -> dict[str, str]:
    path = _config_path()
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        base_url = data.get("base_url", "")
        token = data.get("token", "")
        if not isinstance(base_url, str) or not isinstance(token, str) or not token:
            raise ValueError("Invalid CLI configuration.")
        return {"base_url": base_url.rstrip("/"), "token": token}
    except FileNotFoundError as exc:
        raise RuntimeError("Not signed in. Run 'glory auth' first.") from exc
    except (json.JSONDecodeError, AttributeError, ValueError) as exc:
        raise RuntimeError("CLI configuration is invalid. Run 'glory auth' again.") from exc


def _validate_base_url(value: str) -> str:
    parsed = urlsplit(value.strip())
    if parsed.scheme != "https" or not parsed.netloc or parsed.username or parsed.password or parsed.path not in ("", "/") or parsed.query or parsed.fragment:
        raise ValueError("Enter the school's HTTPS app URL, without a path or query string.")
    return value.strip().rstrip("/")


def _auth(_: argparse.Namespace) -> int:
    base_url = _validate_base_url(input("School app HTTPS URL: "))
    print("Sign in to the school dashboard in your browser, open /cli, and generate a 10-minute token.")
    token = getpass.getpass("Paste the temporary token (input is hidden): ").strip()
    if not token or any(ch.isspace() for ch in token):
        raise ValueError("The token is empty or contains whitespace.")
    _save_config(base_url, token)
    print("CLI token saved in your private local configuration.")
    print("The token expires automatically. Run 'glory auth' again when it expires.")
    return 0


def _logout(_: argparse.Namespace) -> int:
    path = _config_path()
    try:
        path.unlink()
        print("Local CLI token removed.")
    except FileNotFoundError:
        print("No saved CLI token was found.")
    return 0


class ApiError(Exception):
    """A failed read from the school app API (message is safe to show to the user)."""

    def __init__(self, message: str, status: int | None = None) -> None:
        super().__init__(message)
        self.status = status


def api_get_json(path: str, params: dict[str, Any]) -> Any:
    """GET one read-only endpoint and return the parsed JSON. Raises ApiError on failure."""
    config = _load_config()
    query = urllib.parse.urlencode({key: value for key, value in params.items() if value is not None})
    url = f"{config['base_url']}/api/cli/v1/{path}"
    if query:
        url += "?" + query
    request = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Bearer {config['token']}",
            "Accept": "application/json",
            "Cache-Control": "no-store",
        },
        method="GET",
    )
    try:
        opener = urllib.request.build_opener(_NoRedirect())
        with opener.open(request, timeout=30) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        try:
            data = json.loads(exc.read().decode("utf-8"))
            message = data.get("error", {}).get("message", f"HTTP {exc.code}")
        except (json.JSONDecodeError, AttributeError):
            message = f"HTTP {exc.code}"
        if exc.code == 401:
            message += " Your token may have expired. Run 'glory auth' to generate a new one."
        raise ApiError(message, exc.code) from exc
    except urllib.error.URLError as exc:
        raise ApiError(f"Could not reach the school app: {exc.reason}") from exc
    except json.JSONDecodeError as exc:
        raise ApiError("The school app returned an invalid JSON response.") from exc


def _api_get(path: str, params: dict[str, Any]) -> int:
    try:
        data = api_get_json(path, params)
    except ApiError as exc:
        print(f"Glory Schools API: {exc}", file=sys.stderr)
        return 1
    print(json.dumps(data, indent=2, ensure_ascii=False))
    return 0


def _pagination(args: argparse.Namespace) -> dict[str, Any]:
    return {"page": args.page, "pageSize": args.page_size}


def _add_pagination(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--page", type=int, default=1, help="Result page (default: 1)")
    parser.add_argument("--page-size", type=int, default=20, help="Rows per page, 1–50 (default: 20)")


def _add_search(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--q", help="Optional search text")
    _add_pagination(parser)


def main() -> int:
    parser = argparse.ArgumentParser(
        prog="glory",
        description="Read-only command-line access to Glory Schools.",
    )
    commands = parser.add_subparsers(dest="command", required=True)

    auth_parser = commands.add_parser("auth", help="Save a short-lived token generated from the school dashboard")
    auth_parser.set_defaults(handler=_auth)
    logout_parser = commands.add_parser("logout", help="Remove the saved local token")
    logout_parser.set_defaults(handler=_logout)

    exams = commands.add_parser("exams", help="List examination sessions")
    _add_search(exams)
    exams.set_defaults(handler=lambda a: _api_get("exams", {**_pagination(a), "q": a.q}))

    papers = commands.add_parser("papers", help="List question papers for an examination")
    papers.add_argument("exam_id")
    papers.add_argument("--class-id")
    papers.add_argument("--subject-id")
    _add_pagination(papers)
    papers.set_defaults(handler=lambda a: _api_get(f"exams/{urllib.parse.quote(a.exam_id, safe='')}/papers", {
        **_pagination(a), "classId": a.class_id, "subjectId": a.subject_id,
    }))

    students = commands.add_parser("students", help="Search the student directory")
    _add_search(students)
    students.add_argument("--class-id")
    students.add_argument("--status")
    students.set_defaults(handler=lambda a: _api_get("students", {
        **_pagination(a), "q": a.q, "classId": a.class_id, "status": a.status,
    }))

    classes = commands.add_parser("classes", help="List classes and subjects")
    _add_search(classes)
    classes.set_defaults(handler=lambda a: _api_get("classes", {**_pagination(a), "q": a.q}))

    attendance = commands.add_parser("attendance", help="Read the student attendance report")
    attendance.add_argument("--from", dest="date_from", help="Start date YYYY-MM-DD")
    attendance.add_argument("--to", dest="date_to", help="End date YYYY-MM-DD")
    attendance.add_argument("--class-id")
    _add_pagination(attendance)
    attendance.set_defaults(handler=lambda a: _api_get("attendance", {
        **_pagination(a), "from": a.date_from, "to": a.date_to, "classId": a.class_id,
    }))

    fees = commands.add_parser("fees", help="Read fee invoices and payment receipts")
    fees.add_argument("--q", help="Search invoice number, admission number or student name")
    fees.add_argument("--class-id")
    fees.add_argument("--status", choices=["UNPAID", "PARTIALLY_PAID", "PAID", "OVERDUE", "WAIVED"])
    _add_pagination(fees)
    fees.set_defaults(handler=lambda a: _api_get("fees/invoices", {
        **_pagination(a), "q": a.q, "classId": a.class_id, "status": a.status,
    }))

    args = parser.parse_args()
    try:
        if args.command not in {"auth", "logout"}:
            if args.page < 1 or args.page_size < 1 or args.page_size > 50:
                raise ValueError("--page must be positive and --page-size must be between 1 and 50.")
        return args.handler(args)
    except (RuntimeError, ValueError) as exc:
        print(str(exc), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
