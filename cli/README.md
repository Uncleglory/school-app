# Glory Schools CLI

The first CLI release is read-only. It uses the school app's HTTPS API and a short-lived token generated after signing in to the existing dashboard. It does not connect directly to Neon.

## Requirements

- Python 3.10 or newer
- A staff account with an eligible role: ADMIN, MANAGER, REGISTRAR, ACCOUNTANT or LIBRARIAN
- Access to the Glory Schools dashboard

## Install

From this folder:

```bash
python -m pip install .
```

This installs the `glory` command.

## Sign in

1. Sign in to the Glory Schools dashboard in your browser.
2. Open `/cli` on the same school app domain.
3. Generate and copy the 10-minute token.
4. In a terminal, run `glory auth`.
5. Enter the school's HTTPS app URL when prompted.
6. Paste the token at the hidden prompt.

The token is saved in the current user's local configuration directory. On macOS/Linux the file is `~/.config/glory-schools/config.json`, with owner-only permissions. On Windows it is stored under the user's application data directory. Do not copy or share this file.

When the token expires, repeat the sign-in steps. To remove the local token, run `glory logout`.

## Read commands

```bash
glory exams
glory papers EXAM_ID
glory students --q "Adebayo"
glory classes
glory attendance --from 2026-11-01 --to 2026-11-15
glory fees --status PARTIALLY_PAID
```

All list commands support `--page` and `--page-size` (maximum 50). Search and filters are available on the relevant commands; run `glory COMMAND --help` for details.

## Security

- The token expires after 10 minutes.
- API requests use HTTPS and an Authorization Bearer header.
- Redirects are not followed, preventing the CLI from forwarding its token to another host.
- The API checks the current staff account and role on every request.
- The CLI has no write commands. It cannot create or modify students, exams, attendance, invoices or payments.
- Never paste the token into a command-line argument, chat, email or screenshot.

## Agent (read-only assistant)

`glory-agent` lets Claude answer questions by calling the same read-only routes. It has six fixed tools, no shell, no file access, no database connection and no write tools. See `docs/GLORY_AGENT.md`.

```bash
python -m pip install ".[agent]"
export ANTHROPIC_API_KEY=...   # in your own terminal only; never commit it
glory auth
glory-agent "Which students owe fees in JS2?"
```
