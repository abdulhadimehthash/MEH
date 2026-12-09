# MEH

Private, single-user personal manager PWA (Phase 1: **Documents** and **Passwords**).

## Tech Stack

- Next.js 15 (App Router) + TypeScript + Tailwind CSS
- Supabase (Auth, Postgres, Storage via `@supabase/supabase-js`)
- Installable PWA (`manifest.webmanifest`, icons, service worker)

## Environment Variables

Copy `.env.example` to `.env.local` and set:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-or-publishable-key
NEXT_PUBLIC_MEH_EMAIL=you@example.com
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

Never expose or use the Supabase `service_role` key in the frontend.

## Database & Storage Setup

1. Open your Supabase project's **SQL Editor**.
2. Paste the full contents of [`supabase/migrations/001_init.sql`](supabase/migrations/001_init.sql) into the Supabase SQL Editor and run it once.
   - Creates `documents`, `document_photos`, and `passwords` tables with Row Level Security (`user_id = auth.uid()`).
   - Adds the `enforce_max_5_photos` trigger on `document_photos`.
   - Creates the private `documents` storage bucket and RLS policies on `storage.objects`.

## Create the Single User

MEH uses a single Supabase Auth user whose email matches `NEXT_PUBLIC_MEH_EMAIL` and whose password is your **6-digit numeric PIN**:

1. In Supabase Dashboard, go to **Authentication → Users → Add user → Create new user**.
2. Enter the email matching `NEXT_PUBLIC_MEH_EMAIL`.
3. Enter your 6-digit numeric PIN as the password (e.g. `123456`).
4. Ensure **Auto Confirm User** is enabled.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Deploy on Render (Static Site)

1. Create a new **Static Site** on Render connected to this repository.
2. Configure:
   - **Build Command:** `npm install && npm run build`
   - **Publish Directory:** `out`
3. Add the 4 `NEXT_PUBLIC_*` environment variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_MEH_EMAIL`, `NEXT_PUBLIC_SITE_URL` set to your Render URL) as **build-time environment variables**.
4. Deploy.
