# Supabase Setup Guide for LifeOS

LifeOS uses Supabase Authentication, PostgreSQL, and Row Level Security (RLS). Never place your `service_role` key inside frontend code or `.env` variables prefixed with `VITE_`.

## 1. Create a Supabase Project
1. Sign in at [supabase.com](https://supabase.com) and create a new project.
2. Choose a strong database password and a region close to you (e.g., **South Asia (Mumbai)** for `Asia/Kolkata`).

## 2. Run the Database Migration
1. Open **SQL Editor** in your Supabase dashboard.
2. Copy the entire contents of `supabase/migrations/0001_initial_schema.sql` and run it.
   - Or, using the Supabase CLI:
     ```bash
     supabase link --project-ref <your-project-ref>
     supabase db push
     ```
3. Confirm in **Table Editor** that all 10 tables exist with RLS enabled:
   - `profiles`, `subjects`, `study_sessions`, `habits`, `habit_logs`, `tasks`, `workouts`, `exercises`, `workout_sets`, `body_metrics`

## 3. Configure Environment Variables
1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. In Supabase, go to **Project Settings → API** and fill in:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_KEY
   ```
3. Restart the dev server (`npm run dev`).

## 4. Auth Settings (Recommended)
1. Go to **Authentication → Providers → Email**.
2. Ensure **Email** provider is enabled.
3. For quick local testing you may optionally disable "Confirm email", or configure SMTP / use the confirmation link email for production.
4. Under **Authentication → URL Configuration**, add your local (`http://localhost:5173`) and deployed URLs to **Redirect URLs**.

## 5. Starter Habits
After signing up and opening `/habits`, you can click **Load Starter Habits** to create the 5 recommended habits (`Study`, `Gym`, `Reading`, `Drinking water`, `Sleep routine`) directly in your Supabase database.
