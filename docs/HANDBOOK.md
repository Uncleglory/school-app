# Glory Schools app - Handbook for every assistant (and every person)

Read this first. It is the one set of rules shared by Claude, Kimi, ChatGPT and anyone else who touches this project.
The assistants do not share memory with each other, so this file is the memory.

Owner: the proprietor of Glory Schools, Okuku, Osun State, Nigeria. Contact the owner before anything that cannot be undone.

## 1. What this project is
- `school-app`: a Next.js (App Router) + Prisma + NextAuth school management app.
- Code: GitHub `Uncleglory/school-app` (private). Live site: Vercel project `school-app` (production deploys from `main`).
- Data: Neon Postgres, project `shiny-night-13276054`, production branch `production`.
- Not the same project as "gs360" (an older, separate system).

## 2. The golden rules
1. **Never change production data or code directly.** Code goes through a branch and a pull request. Vercel's preview build must pass before merging.
2. **Read-only by default for the database.** Kimi and any analysis assistant use the `kimi_readonly` login (read everything except password hashes). Only the deploy workflow and the owner's trusted Claude session change live data.
3. **Before any bulk change** (merging records, resetting passwords, deleting, mass updates) make a restore point first: a Neon backup branch named `backup-before-<what>-<date>` (the free plan allows only one snapshot), and tell the owner what will change.
4. **Never paste secrets into chat or commit them**: database URLs, API keys (Africa's Talking, Resend, Vercel Blob), passwords. Put them in Vercel's environment settings.
5. **Never send real SMS or emails to parents without the owner's say-so.** Test with the owner's own number only, when asked.
6. **Say what you did.** Every change ends with a plain-language summary the owner can read, and the PR/commit history is the record.
7. **Privacy.** Student and parent data (names, phones, fees, results) stays inside this project. Do not copy it into other tools or public places.

## 3. People and roles in the app
ADMIN (proprietor), MANAGER (school director / "School Manager"; everything except fees, users and fee resets), REGISTRAR (attendance for all classes, students, classes; no fees, no user creation), TEACHER, ACCOUNTANT, LIBRARIAN, STAFF, STUDENT, PARENT.
- Students sign in with their admission number (format `GS-2026-xxx`).
- Parents sign in with the parent phone number saved on the child's record (accounts made on the Parent Logins page).
- Staff sign in with email.
- Five wrong passwords pause an account for 15 minutes.
- New logins must change their password at first sign-in.

## 4. Where things live (main pages)
Students, Classes, Subjects, Attendance (+ Summary), Fees (+ Collections dashboard, Clearance, Receipts), Exams (Questions, By Class, Print, Bulk Import, Report Card), Quick Mark (type each pupil's A-D answers; the app marks them against the stored key; Admin/Manager/Teacher), Results, Start of Term (terms, copy fees, invoices), Report Cards (+ publish to parents), Message Parents (class SMS, absentees, fee reminders), Student Logins, Parent Logins, Student ID Cards, Learning Library, Materials, Notifications, Work Hub (tasks, projects, routines; Admin/Manager), File Storage (Admin), Two-Step Login, Reports (Admin), Settings (Admin), Users (Admin), My Children and My Results (parents and students).

Automated jobs: a Friday weekly summary email (Vercel Cron, 16:00 Lagos, protected by `CRON_SECRET`) and a nightly encrypted database backup (section 8).

Printing pages (clearance passes, receipts, report cards, ID cards) share one pattern: a hidden print area plus an `@media print` block that hides the sidebar. Copy that pattern for new printable pages.

## 5. Environments (the cause of past confusion)
| Where | Database | Used for |
|---|---|---|
| Production (Vercel, `main`) | Neon `production` branch | The real school data |
| Vercel Preview (pull requests) | a separate Neon preview branch (restricted login) | Checking a change before merging |
| Local laptop | cannot reach Neon on port 5432 | Do not rely on it |

- Database **schema changes** are applied by running additive SQL on Neon (production first, then the preview branch), *before* merging the code that needs them. Prisma `db push` does not work from the laptop.
- `prisma generate` cannot run in the cloud sandbox; the Vercel preview build is the type-check.

## 6. How to make a change (the standard workflow)
1. Read the code you are about to touch. Match the existing patterns (server actions in `src/server/actions`, pages in `src/app/(dashboard)/dashboard`, components in `src/components`).
2. New branch from `main` (`feat/...`, `fix/...`, `docs/...`).
3. If the database needs a change: restore point, then additive SQL, then code.
4. Commit, push, open a pull request.
5. Wait for the Vercel preview and the "Validate school app" check (schema, type check, tests) to report success.
6. Merge only if the owner has authorised merging (currently they have). Confirm production deployed (`main` status green).
7. Update this handbook if a rule or page changed.

Do not push straight to `main`, even for small tweaks such as layout or font sizes. A direct push goes live as soon as it builds, and on 1 Nov two direct pushes failed to build before a third fixed them. Tools that only suggest changes (Codex, ChatGPT) must open a pull request, and a pull request marked draft is not ready to merge.

## 7. Money and messages
- Fees: Invoice (amount, amountPaid, status UNPAID / PARTIALLY_PAID / PAID / OVERDUE / WAIVED) and Payment (receipt numbers `RCP-...`). Recorded from the paper ledger by the owner via Claude. Never change recorded payments without being asked.
- SMS: Africa's Talking (username `gloryschools`). The branded sender ID is still pending approval. Messages with the naira sign cost more per SMS; write "N" instead.
- Email: Resend; parent emails stay blocked until the school's domain is verified.
- Bulk sends are capped (150 students per absentee or fee send) and always show a review step.

## 8. Backups
- A spreadsheet backup of students, fees, payments and staff is kept in the Drive folder "Glory Schools Backups" (talk2gloryschool@gmail.com), made on request each Friday.
- A nightly encrypted copy of the whole database runs at 02:30 Lagos time (GitHub Actions workflow "Nightly database backup"). It is kept as a GitHub artifact for 30 days and can also be run on demand from the Actions tab. It uses the read-only `backup_reader` login and two repository secrets (`BACKUP_DATABASE_URL`, `BACKUP_PASSPHRASE`). The passphrase is held by the owner; without it the files cannot be opened.
- Neon backup branches before risky changes (section 2).
- Restoring is done from Neon or from a decrypted nightly copy; ask the owner before restoring anything.

## 9. Open items (keep this list current)
- Request the Africa's Talking sender ID; verify the Resend domain (parent emails and the Friday summary depend on it).
- Upload the remaining student photos; check File Storage (Admin) before deciding on a storage upgrade.
- Teachers to return filled parent-phone sheets; load them into empty `parentPhone` fields only. Several parents share one phone number (siblings); that is expected.
- Correct term dates on the Start of Term page (Admin/Accountant); teachers create exams and enter scores. No exam scores, teaching materials or published report cards have been entered yet.
- Exam bank: first-term questions for every class are loaded into the one "First term" exam. Quick Mark is built (page `/dashboard/quick-mark`): it saves each pupil's objective plus theory marks into Results as a score out of 100. It does not store the typed letters, only the final score. Before real use, confirm the paper totals shown on the page match the printed papers (stored theory marks differ by level: JSS 15 each, SSS 10 each, Primary 2 each).
- Run "Require all students to change password" only after ID cards are handed out.
- Two-Step Login is on for one of the two admin accounts. The second admin account and the Manager account have not switched it on yet (menu item "Two-Step Login").
- Pull request #61 (replace exam papers) is a draft from another assistant and needs the review notes before it can merge. Dependabot upgrades to Prisma 7 and TypeScript 7 are major version jumps: test in a preview first, never merge blindly.
- No automated tests cover the main app yet; CI runs the schema check and type check, and lints the exam files only.

## 10. Working with several assistants
- **Claude** (with GitHub, Vercel, Neon, Drive): builds and applies changes, runs the workflow in section 6.
- **Kimi** (read-only Neon, Composio, Perplexity): analysis, questions about the data, research. Proposes changes as text; Claude applies them.
- **ChatGPT**: has been used for Learning Library work; it commits to feature branches and follows the same pull request workflow.
- **Perplexity**: research only (curriculum, exam boards, prices).
- **Composio**: connects Gmail, Calendar, Drive, Sheets. Anything it sends or writes outside the app needs the owner's approval first.

## 11. Voice assistant (ElevenLabs)
A microphone button (bottom-right of every dashboard page) opens "Glory Schools Assistant". Admin, Manager and Accountant only; each command also checks its own roles on the server (fees: Admin and Accountant; staff attendance: Admin and Manager).
- **How it works:** tapping the mic calls `POST /api/voice/session` (checks the login, role and active flag). That returns a short-lived signed pass (30 minutes; the widget ends the chat 2 minutes early) and a one-time signed link. The agent is set to "require sign-in", so a conversation cannot start without that link. The pass goes to the agent as the `session_token` variable, and the agent's tools send it back on every call.
- **Tools** (all in `src/app/api/voice/*`, each needs the shared key `VOICE_AGENT_API_KEY` and a valid pass): `fee-balance`, `staff-attendance`, `record-payment` (only runs after the person says yes to a read-back; receipt note "Recorded by voice assistant"). `open_page` runs in the browser and can open Dashboard, Fees, Materials, Users, Attendance or Exams (`src/lib/voice-pages.ts`).
- **Vercel environment variables** (Production and Preview): `VOICE_AGENT_API_KEY` (same value as the secret on the ElevenLabs tools), `ELEVENLABS_API_KEY` (server only, used to request signed links), `ELEVENLABS_AGENT_ID`.
- **Limits:** the ElevenLabs free plan has a small monthly allowance of conversation minutes. When it runs out the widget shows "unavailable right now".
- **Changing a page or role rule:** update `src/lib/voice-roles.ts` / `src/lib/voice-pages.ts`, and keep `open_page`'s list of pages on the ElevenLabs agent in step with them. Tests: `npm run test:voice-agent`.

