# Deploy to Vercel + Enable Email / SMS

This guide gets your School Management System live on Vercel with a free Postgres database, email alerts (Resend), and optional SMS (Africa’s Talking).

---

## 1. Database — Neon (free Postgres)

1. Go to [https://console.neon.tech](https://console.neon.tech) and sign up / log in.
2. **Create a project** (e.g. `school-app`).
3. Copy the **connection string** (looks like `postgresql://user:pass@ep-xxx.region.aws.neon.tech/neondb?sslmode=require`).

Keep this for Vercel env vars.

---

## 2. Email — Resend (free tier)

1. Go to [https://resend.com](https://resend.com) → sign up.
2. **API Keys** → Create API Key → copy it (`re_...`).
3. For testing you can send **to your own email** using `onboarding@resend.dev` as the from address.
4. For production: add and verify your domain under **Domains**, then set  
   `EMAIL_FROM="Your School <noreply@yourdomain.com>"`.

---

## 3. SMS — Africa’s Talking (optional)

1. [https://account.africastalking.com](https://account.africastalking.com) → sign up.
2. Use the **Sandbox** first (free).
3. Copy **API Key** and **Username** (`sandbox` for sandbox).
4. In sandbox, only numbers you whitelist can receive SMS.

---

## 4. Deploy on Vercel

### Option A — GitHub (recommended)

1. Push this project to a GitHub repo:
   ```bash
   cd school-app
   git init
   git add .
   git commit -m "School management app"
   # Create repo on GitHub, then:
   git remote add origin https://github.com/YOUR_USER/school-app.git
   git branch -M main
   git push -u origin main
   ```

2. Go to [https://vercel.com](https://vercel.com) → **Add New Project** → import the repo.

3. **Environment Variables** — add these in the Vercel project settings:

   | Name | Value |
   |------|--------|
   | `DATABASE_URL` | Neon connection string |
   | `AUTH_SECRET` | Run `npx auth secret` locally and paste |
   | `AUTH_URL` | `https://YOUR-PROJECT.vercel.app` (after first deploy you can set this) |
   | `NEXT_PUBLIC_APP_URL` | Same as `AUTH_URL` |
   | `RESEND_API_KEY` | `re_...` |
   | `EMAIL_FROM` | `School App <onboarding@resend.dev>` |
   | `AT_API_KEY` | (optional) |
   | `AT_USERNAME` | (optional) `sandbox` |

4. Click **Deploy**.

5. After deploy, set `AUTH_URL` and `NEXT_PUBLIC_APP_URL` to the real URL if you used a placeholder, then **Redeploy**.

### Option B — Vercel CLI

```bash
npm i -g vercel
cd school-app
vercel login
vercel
# Follow prompts, then add env vars in the dashboard and:
vercel --prod
```

---

## 5. Push the database schema

After the first successful deploy (so `DATABASE_URL` is available):

**Locally** (with your Neon URL in `.env`):

```bash
npx prisma db push
npm run db:seed
```

Or use Neon’s SQL editor / Prisma from your machine — both work.

---

## 6. Test

1. Open `https://YOUR-PROJECT.vercel.app`
2. Login: `admin@school.com` / `password123`
3. Mark a student **Absent** → check:
   - **Notifications** in the app
   - Your email inbox (if Resend is configured)
4. Record a fee payment → same checks

---

## 7. Important notes

- **Resend free tier**: limited to your own email until you verify a domain.
- **AUTH_SECRET** must be set in production or login will fail.
- **Prisma** runs `prisma generate` on `postinstall` — Vercel handles this automatically.
- If build fails on Prisma, ensure `DATABASE_URL` is set for the **Build** environment as well (Vercel → Settings → Environment Variables → Production + Preview + Development).

---

## Quick checklist

- [ ] Neon project + `DATABASE_URL`
- [ ] Resend API key + `EMAIL_FROM`
- [ ] `AUTH_SECRET` generated
- [ ] Repo on GitHub → imported to Vercel
- [ ] Env vars set on Vercel
- [ ] Deploy succeeded
- [ ] `npx prisma db push` + `npm run db:seed` against Neon
- [ ] Login works
- [ ] Absence / payment creates in-app notification + email

You’re live. 🚀

---

## 5. Environments: which database does each link use?

| Where | How you reach it | Database it must use |
|-------|------------------|----------------------|
| **Production** | the main address (`school-app-sand-ten.vercel.app`) | Neon branch `production` (the real school data) |
| **Preview** | the long test links Vercel creates for every GitHub branch | separate Neon project `glory-schools-preview` (safe to break) |

Rules that prevent most problems:

1. **Real work happens only on the Production address.** Test links are for checking new features. Do not record real payments, attendance or results on them.
2. `DATABASE_URL` must be set for **both** Production and Preview in Vercel. If Preview has none, logging in on a test link fails. Preview points at the separate `glory-schools-preview` Neon project, so a test link cannot reach production data even by mistake.
3. Database column changes are Prisma migrations in `prisma/migrations/`. The Vercel build applies them with `prisma migrate deploy` (see "Migrations" below). Older hand-run SQL files stay in `prisma/sql/` for history.
4. Only code merged into `main` goes live. Work on other branches never touches the live app.
5. The preview database lives in its own Neon project. If it is ever recreated, update the Vercel Preview `DATABASE_URL` and baseline it (see "Migrations").

## 6. When something breaks: check in this order

1. **Open `/api/health`** on the address you are using (for example `https://school-app-sand-ten.vercel.app/api/health`).
   - `"status":"ok"` -> the app and database are fine; the problem is probably a wrong password or email.
   - `"database":"unreachable"` or a name under `missingSettings` -> a setting or the database is the problem (see 2 and 3).
2. **Vercel -> Settings -> Environment Variables:** confirm `DATABASE_URL` and `AUTH_SECRET` exist for the environment you are using.
3. **Neon console:** confirm the project is not paused and the branch exists.
4. **Vercel -> Deployments:** a red "Error" deployment means that branch failed to build. The live site keeps running the last good version.
5. **Login says "The school system is having a problem"** -> this is a system fault, not a wrong password. Check steps 1-3.
6. **Login says "Wrong email/admission number or password"** -> the details are wrong. An admin can reset the password.

## 7. Known limits

- **Parent emails:** Resend only delivers to the account owner until a domain is verified at resend.com/domains and `EMAIL_FROM` is changed to that domain. Until then parents are reached by SMS (Africa's Talking), not email.
- **Login lockout:** 5 wrong passwords in a row pause that account for 15 minutes (it unlocks by itself). A correct login clears the count. Note that someone could pause another person's account by typing wrong passwords for it; the pause always ends on its own.
- **Database history:** Neon keeps only about 6 hours of point-in-time history on this plan. Before any risky data change, create a Neon branch as a backup first.

---

## Migrations

- Add a change with `npx prisma migrate dev --create-only --name <what>` on a laptop with a safe local database, review the SQL, commit it under `prisma/migrations/`, and open a pull request.
- The Vercel build runs `scripts/migrate-deploy.mjs`, which runs `prisma migrate deploy` using `DATABASE_URL_UNPOOLED` when it is set.
- Make a Neon restore point (`backup-before-<what>-<date>`) before any migration that changes or removes existing data.

### One-time baseline (before this first goes live)

Production and the preview database were built by hand-run SQL and `db push`, so neither has a `_prisma_migrations` history table. Until it exists, `prisma migrate deploy` stops with error P3005 and the build fails. For each database, once:

1. Make a restore point.
2. Mark every migration already in the database as applied: `npx prisma migrate resolve --applied <migration_folder_name>` (or create `_prisma_migrations` and insert the rows with Prisma's checksums).
3. Check that `npx prisma migrate status` reports the database is up to date.

Do this for production and for the preview database **before** merging the pull request that switches the build, otherwise every build fails.
