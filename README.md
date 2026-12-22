# My Website — Cloud Quiz Platform

A React + Supabase + Netlify starter for a shared learning platform.

## Included in this starter

- Email/password authentication.
- Cloud database for quizzes, questions, notes, tournaments, participants and results.
- Private Supabase Storage bucket for PDFs and learning materials.
- Realtime refresh for shared quizzes, notes, tournaments, participants and submissions.
- Student practice quiz flow and saved attempts.
- Administrator-only quiz and note publishing.
- Teacher-only tournament creation and host controls.
- Four-digit room codes.
- Server-side answer marking for tournament submissions.
- Student analytics and teacher tournament overview.
- Netlify single-page-app routing.

## Important implementation notes

This is a functional starter/MVP, not a fully audited examination system. Before using it for high-stakes exams, add question scheduling, server-authoritative timers and question progression, anti-cheating controls, rate limiting, audit logs, backups, and load testing. The current tournament room provides a basic shared live flow, teacher question entry, server-side answer marking, and a live leaderboard. The live flow is a foundation: it does not yet enforce synchronized question timers or teacher-controlled question-by-question progression.

## Step 1 — Create Supabase project

1. Open https://supabase.com and sign in.
2. Create a new project.
3. Choose a strong database password and save it somewhere secure.
4. Wait for the project to finish provisioning.

## Step 2 — Create database and security rules

1. In Supabase, open **SQL Editor**.
2. Choose **New query**.
3. Open `supabase/schema.sql` from this ZIP.
4. Copy the complete SQL file into the editor.
5. Click **Run**.
6. Confirm the tables and `learning-materials` bucket were created.

Run this on a fresh Supabase project. If you already have tables with the same names, review the SQL first rather than blindly rerunning it.

## Step 3 — Enable email/password authentication

1. Open **Authentication → Providers**.
2. Ensure **Email** is enabled.
3. For a real public launch, keep email confirmation enabled.
4. Under Authentication URL configuration, add your local and deployed site URLs to the allowed redirect URLs.

## Step 4 — Configure the first administrator

New signups are always students. Do not let users choose their own role.

1. Create your own account through the website after deploying locally, or through Supabase Authentication → Users.
2. In Supabase SQL Editor, run this command with your actual account email:

```sql
update public.profiles
set role = 'admin'
where email = 'YOUR-EMAIL@example.com';
```

3. Create teacher accounts normally, then promote only trusted teacher accounts:

```sql
update public.profiles
set role = 'teacher'
where email = 'TEACHER-EMAIL@example.com';
```

Only admins can promote users using the trusted Supabase SQL editor. Never expose service-role keys in browser code.

## Step 5 — Get Supabase connection details

1. Open **Project Settings → API** (or **API Keys** in the newer dashboard).
2. Copy the Project URL.
3. Copy the publishable key (or legacy anon key).
4. In the project folder, duplicate `.env.example` and name the copy `.env`.
5. Paste the values:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
```

The browser key is designed for public clients. Security comes from RLS and database permissions. Never use the `service_role` or secret key here.

## Step 6 — Run the website on your computer

Install Node.js LTS from https://nodejs.org.

Open a terminal inside this project folder and run:

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (usually http://localhost:5173).

## Step 7 — Deploy to Netlify

1. Upload this project to a GitHub repository.
2. In Netlify choose **Add new site → Import an existing project**.
3. Connect the GitHub repository.
4. Build command: `npm run build`
5. Publish directory: `dist`
6. Add these environment variables in Netlify site settings:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
7. Deploy the site.
8. Add the deployed Netlify URL to Supabase Authentication allowed redirect URLs.

## Role permissions

| Action | Student | Teacher | Admin |
|---|---:|---:|---:|
| View published quizzes | Yes | Yes | Yes |
| Practice quizzes | Yes | Yes | Yes |
| Read shared notes | Yes | Yes | Yes |
| Upload notes | No | No | Yes |
| Create/publish practice quizzes | No | No | Yes |
| Host tournaments | No | Yes | Yes |
| Join tournaments | Yes | Yes | Yes |
| Start/pause/end own hosted tournament | No | Yes | Yes |
| Manage users/roles | No | No | Yes (SQL/admin workflow) |

## Data safety and privacy

- `profiles.role` is never supplied from public signup metadata.
- RLS is enabled on all application tables.
- Sensitive tournament answer checking is done in a Postgres function, not trusted to the browser.
- Storage is private; the app creates short-lived signed URLs for reading files.
- Students can read published content but cannot write shared content. Correct practice and tournament answer keys are withheld by database RPCs rather than returned with the question payload.
- Tournament questions store correct answers server-side. For a production exam, add server-authoritative timers, question release windows, attempt limits, audit logs and load testing. The starter sanitizes answer keys in question-fetch RPCs and marks submissions on the server, but is not a fully audited examination product.

## Troubleshooting

- **Profile not ready:** verify the `handle_new_user` trigger exists and the SQL ran successfully.
- **Permission denied:** inspect the table's RLS policies and confirm your account role in `public.profiles`.
- **Google login appears:** this project uses email/password only; disable providers you do not need.
- **Notes cannot open:** check that the private `learning-materials` bucket exists and the user is signed in.
- **Realtime not refreshing:** check Database → Replication and confirm the listed tables are enabled for Realtime.
