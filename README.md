# LifeOS — Personal Productivity Operating System

A full-stack personal life management web application built with **React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Lucide React, Recharts, React Hook Form, Zod, date-fns**, and **Supabase (Authentication + PostgreSQL + Row Level Security)**.

## Features
- **Dashboard (`/dashboard`)** — Time-based greeting, `Asia/Kolkata` date display, live study hours, workout status, habit completion %, pending task count, daily progress ring, weekly productivity chart, today's tasks, and habit checklist.
- **Study Hub (`/study`)** — Subjects CRUD, refresh-safe persistent visual focus timer (backed by persisted `started_at` ISO timestamp in Supabase + `localStorage`), manual session entry, daily study target, weekly/monthly statistics, subject breakdown chart, and history.
- **Fitness Hub (`/fitness`)** — Workout logs & reusable routine templates, exercise and set tracking (reps & kg), automatic personal record detection, body-weight tracker, and progression charts.
- **Habit Tracker (`/habits`)** — Custom habits CRUD, one-click starter habits loader (`Study`, `Gym`, `Reading`, `Drinking water`, `Sleep routine`), duplicate-safe daily logs, honest current/best streaks (missed days never count as completed), 7-day toggles, and a 30-day heatmap.
- **Daily Planner (`/planner`)** — Tasks CRUD with priorities (`Low`/`Medium`/`High`), categories, due dates, overdue highlights, search & filters, and recurring task scheduling.
- **Insights (`/insights`)** — Cross-module Recharts analytics computed strictly from PostgreSQL records with graceful empty states.
- **Settings (`/settings`)** — Display name, timezone (`Asia/Kolkata` default), study/workout targets, connection status, and sign out.

## Prerequisites
- [Node.js](https://nodejs.org/) v20+ (includes `npm`)
- [Git](https://git-scm.com/)
- A free [Supabase](https://supabase.com/) project (for auth & database persistence)

## Local Installation & Running

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   Copy `.env.example` to `.env`:
   - **macOS / Linux**:
     ```bash
     cp .env.example .env
     ```
   - **Windows (PowerShell)**:
     ```powershell
     Copy-Item .env.example .env
     ```

   Open `.env` and fill in your Supabase **public** client keys:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_KEY
   ```

3. **Set up Supabase database & auth**:
   - Create a project on [supabase.com](https://supabase.com/).
   - Open **SQL Editor**, paste the entire contents of `supabase/migrations/0001_initial_schema.sql`, and run it.
   - Verify all 10 tables exist with **RLS enabled**: `profiles`, `subjects`, `study_sessions`, `habits`, `habit_logs`, `tasks`, `workouts`, `exercises`, `workout_sets`, `body_metrics`.
   - Under **Authentication → Providers → Email**, ensure Email auth is enabled.
   - Under **Authentication → URL Configuration**, add `http://localhost:5173` to **Redirect URLs**.
   - Detailed guide: see [`SUPABASE_SETUP.md`](./SUPABASE_SETUP.md).

4. **Start the development server**:
   ```bash
   npm run dev
   ```
   Open the local URL printed by Vite (typically `http://localhost:5173`).

5. **Production build & lint**:
   ```bash
   npm run build
   npm run lint
   ```

## Security Notes
- Never commit `.env` or `.env.local` to Git.
- Never place your Supabase `service_role` key in frontend code or any `VITE_*` variable.
- Row Level Security (RLS) restricts every record to its authenticated owner (`auth.uid()`).

## Project Structure
```text
├── public/                 # Static assets & favicon
├── src/
│   ├── components/         # Layout, route protection, config notice, reusable UI primitives
│   ├── contexts/           # AuthContext (Supabase session + profile hydration)
│   ├── lib/                # Supabase client, date/streak utils, centralized queries, chart theme
│   ├── pages/              # Login, Register, Dashboard, Study, Fitness, Habits, Planner, Insights, Settings
│   ├── types/              # TypeScript interfaces matching PostgreSQL schema
│   ├── App.tsx             # Route definitions
│   ├── index.css           # Glassmorphism design system & Tailwind v4 tokens
│   └── main.tsx            # Entry point
├── supabase/
│   └── migrations/         # PostgreSQL schema & RLS migration SQL
├── .env.example            # Safe placeholder environment variables
├── SUPABASE_SETUP.md       # Step-by-step Supabase setup guide
└── vite.config.ts          # Vite + Tailwind v4 build config
```
