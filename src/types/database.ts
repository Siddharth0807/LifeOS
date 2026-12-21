export type TaskPriority = 'low' | 'medium' | 'high'
export type TaskStatus = 'pending' | 'completed'
export type RecurrenceRule = 'none' | 'daily' | 'weekly' | 'monthly'
export type HabitFrequency = 'daily' | 'weekdays' | 'weekends' | 'weekly'

export interface Profile {
  id: string
  full_name: string | null
  timezone: string
  daily_study_target_minutes: number
  weekly_workout_target: number
  bio: string | null
  created_at: string
  updated_at: string
}

export interface Subject {
  id: string
  user_id: string
  name: string
  color: string
  target_hours_weekly: number
  created_at: string
}

export interface StudySession {
  id: string
  user_id: string
  subject_id: string | null
  session_date: string
  started_at: string | null
  ended_at: string | null
  duration_minutes: number
  notes: string | null
  is_active: boolean
  created_at: string
}

export interface Habit {
  id: string
  user_id: string
  name: string
  description: string | null
  color: string
  frequency: HabitFrequency
  created_at: string
}

export interface HabitLog {
  id: string
  user_id: string
  habit_id: string
  log_date: string
  completed: boolean
  created_at: string
}

export interface Task {
  id: string
  user_id: string
  title: string
  description: string | null
  due_date: string | null
  priority: TaskPriority
  category: string
  status: TaskStatus
  is_recurring: boolean
  recurrence_rule: RecurrenceRule
  completed_at: string | null
  created_at: string
}

export interface Workout {
  id: string
  user_id: string
  name: string
  workout_date: string
  duration_minutes: number
  notes: string | null
  is_template: boolean
  created_at: string
}

export interface Exercise {
  id: string
  user_id: string
  workout_id: string
  name: string
  muscle_group: string
  sort_order: number
  created_at: string
}

export interface WorkoutSet {
  id: string
  user_id: string
  exercise_id: string
  set_number: number
  reps: number
  weight_kg: number
  completed: boolean
  created_at: string
}

export interface BodyMetric {
  id: string
  user_id: string
  metric_date: string
  weight_kg: number
  notes: string | null
  created_at: string
}

export interface WorkoutWithDetails extends Workout {
  exercises: Array<Exercise & { sets: WorkoutSet[] }>
}
