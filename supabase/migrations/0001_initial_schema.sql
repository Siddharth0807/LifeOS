-- LifeOS Initial Database Schema
-- Tables: profiles, subjects, study_sessions, habits, habit_logs, tasks, workouts, exercises, workout_sets, body_metrics
-- Security: Row Level Security (RLS) enabled on all user-owned tables.

create extension if not exists "pgcrypto";

-- =============================================================================
-- 1. Helper trigger for updated_at
-- =============================================================================
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- =============================================================================
-- 2. profiles
-- =============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  timezone text not null default 'Asia/Kolkata',
  daily_study_target_minutes integer not null default 240 check (daily_study_target_minutes between 15 and 960),
  weekly_workout_target integer not null default 4 check (weekly_workout_target between 1 and 14),
  bio text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

alter table public.profiles enable row level security;

create policy "Users can view own profile"
  on public.profiles for select using (auth.uid() = id);
create policy "Users can insert own profile"
  on public.profiles for insert with check (auth.uid() = id);
create policy "Users can update own profile"
  on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
create policy "Users can delete own profile"
  on public.profiles for delete using (auth.uid() = id);

-- Automatically provision profile row when a new auth user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, timezone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data ->> 'timezone', 'Asia/Kolkata')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =============================================================================
-- 3. subjects
-- =============================================================================
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  color text not null default '#3b82f6',
  target_hours_weekly numeric(5, 2) not null default 5 check (target_hours_weekly between 0 and 120),
  created_at timestamptz not null default timezone('utc', now()),
  unique (user_id, name)
);

create index if not exists idx_subjects_user_id on public.subjects(user_id);

alter table public.subjects enable row level security;

create policy "Users can view own subjects"
  on public.subjects for select using (auth.uid() = user_id);
create policy "Users can insert own subjects"
  on public.subjects for insert with check (auth.uid() = user_id);
create policy "Users can update own subjects"
  on public.subjects for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete own subjects"
  on public.subjects for delete using (auth.uid() = user_id);

-- =============================================================================
-- 4. study_sessions
-- =============================================================================
create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  session_date date not null default (timezone('Asia/Kolkata', now()))::date,
  started_at timestamptz,
  ended_at timestamptz,
  duration_minutes integer not null default 0 check (duration_minutes between 0 and 1440),
  notes text,
  is_active boolean not null default false,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_study_sessions_user_date on public.study_sessions(user_id, session_date desc);
create index if not exists idx_study_sessions_subject on public.study_sessions(subject_id);
create unique index if not exists idx_study_sessions_single_active
  on public.study_sessions(user_id)
  where (is_active = true);

alter table public.study_sessions enable row level security;

create policy "Users can view own study sessions"
  on public.study_sessions for select using (auth.uid() = user_id);
create policy "Users can insert own study sessions"
  on public.study_sessions for insert with check (auth.uid() = user_id);
create policy "Users can update own study sessions"
  on public.study_sessions for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete own study sessions"
  on public.study_sessions for delete using (auth.uid() = user_id);

-- =============================================================================
-- 5. habits
-- =============================================================================
create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  description text,
  color text not null default '#8b5cf6',
  frequency text not null default 'daily' check (frequency in ('daily', 'weekdays', 'weekends', 'weekly')),
  created_at timestamptz not null default timezone('utc', now()),
  unique (user_id, name)
);

create index if not exists idx_habits_user_id on public.habits(user_id);

alter table public.habits enable row level security;

create policy "Users can view own habits"
  on public.habits for select using (auth.uid() = user_id);
create policy "Users can insert own habits"
  on public.habits for insert with check (auth.uid() = user_id);
create policy "Users can update own habits"
  on public.habits for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete own habits"
  on public.habits for delete using (auth.uid() = user_id);

-- =============================================================================
-- 6. habit_logs
-- =============================================================================
create table if not exists public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  habit_id uuid not null references public.habits(id) on delete cascade,
  log_date date not null default (timezone('Asia/Kolkata', now()))::date,
  completed boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  unique (habit_id, log_date)
);

create index if not exists idx_habit_logs_user_date on public.habit_logs(user_id, log_date desc);
create index if not exists idx_habit_logs_habit_id on public.habit_logs(habit_id);

alter table public.habit_logs enable row level security;

create policy "Users can view own habit logs"
  on public.habit_logs for select using (auth.uid() = user_id);
create policy "Users can insert own habit logs"
  on public.habit_logs for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.habits h
      where h.id = habit_id and h.user_id = auth.uid()
    )
  );
create policy "Users can update own habit logs"
  on public.habit_logs for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete own habit logs"
  on public.habit_logs for delete using (auth.uid() = user_id);

-- =============================================================================
-- 7. tasks
-- =============================================================================
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 140),
  description text,
  due_date date,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  category text not null default 'Personal',
  status text not null default 'pending' check (status in ('pending', 'completed')),
  is_recurring boolean not null default false,
  recurrence_rule text not null default 'none' check (recurrence_rule in ('none', 'daily', 'weekly', 'monthly')),
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_tasks_user_status_due on public.tasks(user_id, status, due_date);

alter table public.tasks enable row level security;

create policy "Users can view own tasks"
  on public.tasks for select using (auth.uid() = user_id);
create policy "Users can insert own tasks"
  on public.tasks for insert with check (auth.uid() = user_id);
create policy "Users can update own tasks"
  on public.tasks for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete own tasks"
  on public.tasks for delete using (auth.uid() = user_id);

-- =============================================================================
-- 8. workouts
-- =============================================================================
create table if not exists public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  workout_date date not null default (timezone('Asia/Kolkata', now()))::date,
  duration_minutes integer not null default 45 check (duration_minutes between 0 and 600),
  notes text,
  is_template boolean not null default false,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_workouts_user_date on public.workouts(user_id, workout_date desc);

alter table public.workouts enable row level security;

create policy "Users can view own workouts"
  on public.workouts for select using (auth.uid() = user_id);
create policy "Users can insert own workouts"
  on public.workouts for insert with check (auth.uid() = user_id);
create policy "Users can update own workouts"
  on public.workouts for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete own workouts"
  on public.workouts for delete using (auth.uid() = user_id);

-- =============================================================================
-- 9. exercises
-- =============================================================================
create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  workout_id uuid not null references public.workouts(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  muscle_group text not null default 'Full Body',
  sort_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_exercises_workout_id on public.exercises(workout_id);
create index if not exists idx_exercises_user_name on public.exercises(user_id, name);

alter table public.exercises enable row level security;

create policy "Users can view own exercises"
  on public.exercises for select using (auth.uid() = user_id);
create policy "Users can insert own exercises"
  on public.exercises for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.workouts w
      where w.id = workout_id and w.user_id = auth.uid()
    )
  );
create policy "Users can update own exercises"
  on public.exercises for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete own exercises"
  on public.exercises for delete using (auth.uid() = user_id);

-- =============================================================================
-- 10. workout_sets
-- =============================================================================
create table if not exists public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  set_number integer not null check (set_number >= 1),
  reps integer not null check (reps between 0 and 1000),
  weight_kg numeric(6, 2) not null default 0 check (weight_kg >= 0 and weight_kg <= 1000),
  completed boolean not null default true,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_workout_sets_exercise_id on public.workout_sets(exercise_id);
create index if not exists idx_workout_sets_user_id on public.workout_sets(user_id);

alter table public.workout_sets enable row level security;

create policy "Users can view own workout sets"
  on public.workout_sets for select using (auth.uid() = user_id);
create policy "Users can insert own workout sets"
  on public.workout_sets for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.exercises e
      where e.id = exercise_id and e.user_id = auth.uid()
    )
  );
create policy "Users can update own workout sets"
  on public.workout_sets for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete own workout sets"
  on public.workout_sets for delete using (auth.uid() = user_id);

-- =============================================================================
-- 11. body_metrics
-- =============================================================================
create table if not exists public.body_metrics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  metric_date date not null default (timezone('Asia/Kolkata', now()))::date,
  weight_kg numeric(5, 2) not null check (weight_kg > 15 and weight_kg < 400),
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  unique (user_id, metric_date)
);

create index if not exists idx_body_metrics_user_date on public.body_metrics(user_id, metric_date desc);

alter table public.body_metrics enable row level security;

create policy "Users can view own body metrics"
  on public.body_metrics for select using (auth.uid() = user_id);
create policy "Users can insert own body metrics"
  on public.body_metrics for insert with check (auth.uid() = user_id);
create policy "Users can update own body metrics"
  on public.body_metrics for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete own body metrics"
  on public.body_metrics for delete using (auth.uid() = user_id);
