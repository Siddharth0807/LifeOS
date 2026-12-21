import { requireSupabase } from './supabase'
import { shiftDateKey } from './date'
import type {
  BodyMetric,
  Exercise,
  Habit,
  HabitLog,
  StudySession,
  Subject,
  Task,
  Workout,
  WorkoutSet,
  WorkoutWithDetails,
} from '../types/database'

export async function fetchDashboardBundle(userId: string, todayKey: string) {
  const db = requireSupabase()
  const weekStart = shiftDateKey(todayKey, -6)

  const [sessionsRes, habitsRes, logsRes, tasksRes, workoutsRes] = await Promise.all([
    db
      .from('study_sessions')
      .select('*')
      .eq('user_id', userId)
      .eq('is_active', false)
      .gte('session_date', weekStart)
      .lte('session_date', todayKey)
      .order('session_date', { ascending: true }),
    db.from('habits').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
    db
      .from('habit_logs')
      .select('*')
      .eq('user_id', userId)
      .gte('log_date', weekStart)
      .lte('log_date', todayKey),
    db
      .from('tasks')
      .select('*')
      .eq('user_id', userId)
      .order('status', { ascending: true })
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false }),
    db
      .from('workouts')
      .select('*')
      .eq('user_id', userId)
      .eq('is_template', false)
      .gte('workout_date', weekStart)
      .lte('workout_date', todayKey)
      .order('workout_date', { ascending: false }),
  ])

  const firstError =
    sessionsRes.error || habitsRes.error || logsRes.error || tasksRes.error || workoutsRes.error
  if (firstError) throw new Error(firstError.message)

  return {
    sessions: (sessionsRes.data ?? []) as StudySession[],
    habits: (habitsRes.data ?? []) as Habit[],
    habitLogs: (logsRes.data ?? []) as HabitLog[],
    tasks: (tasksRes.data ?? []) as Task[],
    workouts: (workoutsRes.data ?? []) as Workout[],
  }
}

export async function fetchStudyData(userId: string) {
  const db = requireSupabase()
  const [subjectsRes, sessionsRes] = await Promise.all([
    db.from('subjects').select('*').eq('user_id', userId).order('name', { ascending: true }),
    db
      .from('study_sessions')
      .select('*')
      .eq('user_id', userId)
      .order('session_date', { ascending: false })
      .order('created_at', { ascending: false }),
  ])

  if (subjectsRes.error) throw new Error(subjectsRes.error.message)
  if (sessionsRes.error) throw new Error(sessionsRes.error.message)

  return {
    subjects: (subjectsRes.data ?? []) as Subject[],
    sessions: (sessionsRes.data ?? []) as StudySession[],
  }
}

export async function fetchHabitData(userId: string) {
  const db = requireSupabase()
  const [habitsRes, logsRes] = await Promise.all([
    db.from('habits').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
    db.from('habit_logs').select('*').eq('user_id', userId).order('log_date', { ascending: false }),
  ])

  if (habitsRes.error) throw new Error(habitsRes.error.message)
  if (logsRes.error) throw new Error(logsRes.error.message)

  return {
    habits: (habitsRes.data ?? []) as Habit[],
    logs: (logsRes.data ?? []) as HabitLog[],
  }
}

export async function fetchTasks(userId: string): Promise<Task[]> {
  const db = requireSupabase()
  const { data, error } = await db
    .from('tasks')
    .select('*')
    .eq('user_id', userId)
    .order('status', { ascending: true })
    .order('due_date', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })

  if (error) throw new Error(error.message)
  return (data ?? []) as Task[]
}

export async function fetchFitnessData(userId: string) {
  const db = requireSupabase()
  const [workoutsRes, exercisesRes, setsRes, metricsRes] = await Promise.all([
    db
      .from('workouts')
      .select('*')
      .eq('user_id', userId)
      .order('workout_date', { ascending: false })
      .order('created_at', { ascending: false }),
    db
      .from('exercises')
      .select('*')
      .eq('user_id', userId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    db
      .from('workout_sets')
      .select('*')
      .eq('user_id', userId)
      .order('set_number', { ascending: true }),
    db
      .from('body_metrics')
      .select('*')
      .eq('user_id', userId)
      .order('metric_date', { ascending: true }),
  ])

  const firstError = workoutsRes.error || exercisesRes.error || setsRes.error || metricsRes.error
  if (firstError) throw new Error(firstError.message)

  const workouts = (workoutsRes.data ?? []) as Workout[]
  const exercises = (exercisesRes.data ?? []) as Exercise[]
  const sets = (setsRes.data ?? []) as WorkoutSet[]

  const setsByExercise = new Map<string, WorkoutSet[]>()
  for (const s of sets) {
    const arr = setsByExercise.get(s.exercise_id) ?? []
    arr.push(s)
    setsByExercise.set(s.exercise_id, arr)
  }

  const exercisesByWorkout = new Map<string, Array<Exercise & { sets: WorkoutSet[] }>>()
  for (const ex of exercises) {
    const arr = exercisesByWorkout.get(ex.workout_id) ?? []
    arr.push({ ...ex, sets: setsByExercise.get(ex.id) ?? [] })
    exercisesByWorkout.set(ex.workout_id, arr)
  }

  const detailedWorkouts: WorkoutWithDetails[] = workouts.map((w) => ({
    ...w,
    exercises: exercisesByWorkout.get(w.id) ?? [],
  }))

  return {
    workouts: detailedWorkouts,
    bodyMetrics: (metricsRes.data ?? []) as BodyMetric[],
  }
}

export async function toggleTaskComplete(task: Task, todayKey: string): Promise<void> {
  const db = requireSupabase()
  const nextStatus = task.status === 'completed' ? 'pending' : 'completed'

  const { error } = await db
    .from('tasks')
    .update({
      status: nextStatus,
      completed_at: nextStatus === 'completed' ? new Date().toISOString() : null,
    })
    .eq('id', task.id)
    .eq('user_id', task.user_id)

  if (error) throw new Error(error.message)

  // Spawn next occurrence when completing a recurring task
  if (nextStatus === 'completed' && task.is_recurring && task.recurrence_rule !== 'none') {
    const baseDate = task.due_date || todayKey
    const delta =
      task.recurrence_rule === 'daily' ? 1 : task.recurrence_rule === 'weekly' ? 7 : 30
    const nextDue = shiftDateKey(baseDate, delta)
    await db.from('tasks').insert({
      user_id: task.user_id,
      title: task.title,
      description: task.description,
      due_date: nextDue,
      priority: task.priority,
      category: task.category,
      status: 'pending',
      is_recurring: true,
      recurrence_rule: task.recurrence_rule,
    })
  }
}

export async function toggleHabitLog(
  userId: string,
  habitId: string,
  logDate: string,
  currentlyCompleted: boolean,
): Promise<void> {
  const db = requireSupabase()
  if (currentlyCompleted) {
    const { error } = await db
      .from('habit_logs')
      .delete()
      .eq('user_id', userId)
      .eq('habit_id', habitId)
      .eq('log_date', logDate)
    if (error) throw new Error(error.message)
  } else {
    const { error } = await db.from('habit_logs').upsert(
      {
        user_id: userId,
        habit_id: habitId,
        log_date: logDate,
        completed: true,
      },
      { onConflict: 'habit_id,log_date' },
    )
    if (error) throw new Error(error.message)
  }
}
