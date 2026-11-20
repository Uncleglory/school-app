# Glory Schools agent (read-only)

`glory-agent` is a stand-alone assistant built on the read-only CLI API (`/api/cli/v1`). Claude decides which read tool to call; the tools only fetch data.

## What it can do
Answer questions about students, classes, attendance, fee invoices and examination papers, using six tools: `list_exams`, `list_exam_papers`, `search_students`, `list_classes`, `get_attendance`, `list_fee_invoices`.

## What it cannot do (by design)
- No create, update, delete, send, publish, payment or attendance-marking tools.
- No shell, file access, SQL or database credentials (the CLI package never holds Neon secrets).
- Role checks stay on the server: the agent sees only what the signed-in staff role may read, using the same 10-minute token as `glory`.

## Safety measures
- Fixed tool list; unknown tool names and unexpected arguments are rejected before any request.
- Page size capped at 50; text arguments capped at 100 characters; tool results capped at 20,000 characters.
- Tool output is treated as data, never as instructions (the system prompt says so).
- Turn limit of 12 per question.
- Handbook rules still apply: student and parent data stays inside this project, nothing is sent to parents, and write access needs the owner's separate approval (see `CLI_ANYTHING_IMPLEMENTATION_PLAN.md`, section 8).

## Data note
To answer, the agent sends the rows it fetched to the Claude API. Fetched fields are the allow-listed fields of the read routes only (no passwords, tokens or parent contacts).

## Setup
1. `python -m pip install "./cli[agent]"`
2. Put `ANTHROPIC_API_KEY` in your own terminal environment (never in the repository or Vercel).
3. Sign in to the dashboard, open `/cli`, generate the token, run `glory auth`.
4. `glory-agent "your question"`, or `glory-agent` alone for an interactive session. Set `GLORY_AGENT_MODEL` to change the model.

## Tests
`python -m unittest discover -s cli/tests -v` runs without network access or an API key.
