import { DEFAULT_TIMEZONE } from './date'
import type {
  BodyMetric,
  Exercise,
  Habit,
  HabitLog,
  Profile,
  StudySession,
  Subject,
  Task,
  Workout,
  WorkoutSet,
} from '../types/database'

export const GUEST_USER_ID = 'guest'
export const GUEST_MODE_FLAG_KEY = 'lifeos_guest_mode'
const GUEST_DB_KEY = 'lifeos_guest_data_v1'

export interface GuestDatabase {
  profile: Profile
  subjects: Subject[]
  study_sessions: StudySession[]
  habits: Habit[]
  habit_logs: HabitLog[]
  tasks: Task[]
  workouts: Workout[]
  exercises: Exercise[]
  workout_sets: WorkoutSet[]
  body_metrics: BodyMetric[]
}

export function isGuestUser(userId: string | undefined | null): boolean {
  return userId === GUEST_USER_ID
}

export function createGuestProfile(): Profile {
  const now = new Date().toISOString()
  return {
    id: GUEST_USER_ID,
    full_name: 'Guest User',
    timezone: DEFAULT_TIMEZONE,
    daily_study_target_minutes: 240,
    weekly_workout_target: 4,
    bio: null,
    created_at: now,
    updated_at: now,
  }
}

function createEmptyGuestDb(): GuestDatabase {
  return {
    profile: createGuestProfile(),
    subjects: [],
    study_sessions: [],
    habits: [],
    habit_logs: [],
    tasks: [],
    workouts: [],
    exercises: [],
    workout_sets: [],
    body_metrics: [],
  }
}

export function newGuestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `guest-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export function readGuestDb(): GuestDatabase {
  try {
    const raw = localStorage.getItem(GUEST_DB_KEY)
    if (!raw) return createEmptyGuestDb()
    const parsed = JSON.parse(raw) as Partial<GuestDatabase>
    return {
      profile: parsed.profile ?? createGuestProfile(),
      subjects: Array.isArray(parsed.subjects) ? parsed.subjects : [],
      study_sessions: Array.isArray(parsed.study_sessions) ? parsed.study_sessions : [],
      habits: Array.isArray(parsed.habits) ? parsed.habits : [],
      habit_logs: Array.isArray(parsed.habit_logs) ? parsed.habit_logs : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      workouts: Array.isArray(parsed.workouts) ? parsed.workouts : [],
      exercises: Array.isArray(parsed.exercises) ? parsed.exercises : [],
      workout_sets: Array.isArray(parsed.workout_sets) ? parsed.workout_sets : [],
      body_metrics: Array.isArray(parsed.body_metrics) ? parsed.body_metrics : [],
    }
  } catch {
    return createEmptyGuestDb()
  }
}

export function writeGuestDb(db: GuestDatabase): void {
  localStorage.setItem(GUEST_DB_KEY, JSON.stringify(db))
}

export function resetGuestDb(): GuestDatabase {
  const empty = createEmptyGuestDb()
  writeGuestDb(empty)
  localStorage.removeItem('lifeos_active_study_timer')
  return empty
}

export function updateGuestDb<T>(updater: (db: GuestDatabase) => T): T {
  const db = readGuestDb()
  const result = updater(db)
  writeGuestDb(db)
  return result
}

export function getGuestModeFlag(): boolean {
  try {
    return localStorage.getItem(GUEST_MODE_FLAG_KEY) === 'true'
  } catch {
    return false
  }
}

export function setGuestModeFlag(enabled: boolean): void {
  try {
    if (enabled) {
      localStorage.setItem(GUEST_MODE_FLAG_KEY, 'true')
    } else {
      localStorage.removeItem(GUEST_MODE_FLAG_KEY)
    }
  } catch {
    // Ignore storage quota/privacy errors
  }
}
