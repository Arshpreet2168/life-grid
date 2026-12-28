# Life Grid

A mobile-first personal tracking PWA for goals, routines, food, activity, academics, projects and money. Built with React, TypeScript, Supabase and IndexedDB. An optional local Ollama bridge provides food estimates and editable workout suggestions.

**Live app:** https://personal-tracker-self-ten.vercel.app/

Choose **Try Demo** on the sign-in screen to explore 14 days of fictional data without an account. Demo changes stay in a separate browser database and are cleared when you exit. They never sync to Supabase. The local AI processor requires a signed-in account and a running laptop, so it is unavailable in demo mode.

## Features

- Daily goals, weighted reviews, water, sleep, habits and streaks
- Editable workout plans, activity logs and progression charts
- Food logs, editable estimates and reusable meals
- Body measurement trends
- Subjects, attendance, timetables, assignments and exams
- Project tasks, learning notes, wallet balances and monthly budgets
- Weekly and monthly reports, calendar heatmap and JSON/CSV export
- Offline entry with IndexedDB and authenticated cloud sync
- Per-user PostgreSQL row-level security and sync conflict handling
- Installable PWA with an isolated, browser-only demo

## Architecture

The React UI writes personal entries to IndexedDB first. When online, the sync layer calls a Supabase PostgreSQL function with revision checks and operation receipts. Row-level security limits access to each signed-in user. The service worker caches the app shell for offline access.

Demo mode uses a separate IndexedDB database. It does not call the cloud sync function or the AI bridge. The sample records are generated relative to the current date.

For local AI, a signed-in laptop tab sends requests to a loopback-only Node bridge, which calls Ollama. Food values are calculated from a small USDA reference set and should be reviewed as estimates. Workout suggestions are editable.

## Run locally

Requirements are Node.js 22.12 or newer and a Supabase project for personal accounts. Demo mode works without Supabase configuration.

~~~powershell
npm.cmd install
npm.cmd run dev
~~~

Open the URL printed in the terminal and choose **Try Demo**. For cloud sync, copy .env.example to .env.local and enter your Supabase project URL and publishable or legacy anon key. Restart the dev server.

## Configure Supabase

1. Create a project in Supabase.
2. Run supabase/001_foundation.sql in the SQL Editor.
3. Add a user under Authentication → Users. Disable public sign-ups if you want an invitation-only workspace.
4. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your local environment or Vercel project settings. Never use a service-role key in the frontend.
5. For an older installation, run supabase/003_assistant_jobs.sql without rerunning the foundation.

## Optional local AI

Install Ollama from its official site and make the qwen3.5:4b model available. Start Ollama, then run

~~~powershell
& .\scripts\start-assistant.ps1 -WebOrigin 'https://YOUR-APP.vercel.app'
~~~

Use the exact HTTPS origin of your deployment. For the live app above, start-life-grid.cmd uses its origin. Open Assistant in a signed-in laptop tab, enable the processor and allow local network access if your browser asks. Keep the tab and Ollama running. Phone requests can then be processed through the same account. Never expose the bridge or Ollama ports to the internet.

Food references are from USDA FoodData Central SR Legacy. See src/food-reference.json for attribution and identifiers. Unsupported foods can be entered manually.

## Deploy

Build with npm.cmd run build. Deploy the dist output on Vercel, with the two public Supabase environment variables configured. Use the same HTTPS URL on phone and laptop. On mobile, use the browser's Add to Home Screen or Install app action.

## Test

~~~powershell
npm.cmd test
~~~

The tests use Chrome and a local Supabase protocol stub. They cover demo isolation, refresh, offline sync, conflict handling, account isolation, module entry and backup restoration. Local AI reference validation has separate unit tests.

## Privacy

Do not commit .env.local, credentials, database passwords, personal exports or browser data. Keep backups private. Export JSON from Settings for recovery. Free-tier limits and inactivity pauses may affect availability.
