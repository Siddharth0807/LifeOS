import { requireSupabase } from './supabase'
import { shiftDateKey } from './date'
import {
  isGuestUser,
  newGuestId,
  readGuestDb,
  updateGuestDb,
} from './guestStore'
import type {
  BodyMetric,
  Exercise,
  Habit,
  HabitFrequency,
  HabitLog,
  Profile,
  RecurrenceRule,
  StudySession,
  Subject,
  Task,
  TaskPriority,
  Workout,
  WorkoutSet,
  WorkoutWithDetails,
} from '../types/database'

function buildDetailedWorkouts(
  workouts: Workout[],
  exercises: Exercise[],
  sets: WorkoutSet[],
): WorkoutWithDetails[] {
  const setsByExercise = new Map<string, WorkoutSet[]>()
  for (const s of sets) {
    const arr = setsByExercise.get(s.exercise_id) ?? []
    arr.push(s)
    setsByExercise.set(s.exercise_id, arr)
  }

  const exercisesByWorkout = new Map<string, Array<Exercise & { sets: WorkoutSet[] }>>()
  for (const ex of exercises) {
    const arr = exercisesByWorkout.get(ex.workout_id) ?? []
    arr.push({
      ...ex,
      sets: (setsByExercise.get(ex.id) ?? []).sort((a, b) => a.set_number - b.set_number),
    })
    exercisesByWorkout.set(ex.workout_id, arr)
  }

  return workouts.map((w) => ({
    ...w,
    exercises: (exercisesByWorkout.get(w.id) ?? []).sort((a, b) => a.sort_order - b.sort_order),
  }))
}

function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'pending' ? -1 : 1
    if (a.due_date && b.due_date && a.due_date !== b.due_date) {
      return a.due_date.localeCompare(b.due_date)
    }
    if (a.due_date && !b.due_date) return -1
    if (!a.due_date && b.due_date) return 1
    return b.created_at.localeCompare(a.created_at)
  })
}

// =============================================================================
// Read Bundles
// =============================================================================

export async function fetchDashboardBundle(userId: string, todayKey: string) {
  const weekStart = shiftDateKey(todayKey, -6)

  if (isGuestUser(userId)) {
    const db = readGuestDb()
    return {
      sessions: db.study_sessions
        .filter((s) => !s.is_active && s.session_date >= weekStart && s.session_date <= todayKey)
        .sort((a, b) => a.session_date.localeCompare(b.session_date)),
      habits: [...db.habits].sort((a, b) => a.created_at.localeCompare(b.created_at)),
      habitLogs: db.habit_logs.filter((l) => l.log_date >= weekStart && l.log_date <= todayKey),
      tasks: sortTasks(db.tasks),
      workouts: db.workouts
        .filter((w) => !w.is_template && w.workout_date >= weekStart && w.workout_date <= todayKey)
        .sort((a, b) => b.workout_date.localeCompare(a.workout_date)),
    }
  }

  const db = requireSupabase()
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

export async function fetchInsightsBundle(userId: string) {
  if (isGuestUser(userId)) {
    const db = readGuestDb()
    return {
      sessions: db.study_sessions.filter((s) => !s.is_active),
      habits: db.habits,
      habitLogs: db.habit_logs,
      tasks: db.tasks,
      workouts: db.workouts.filter((w) => !w.is_template),
    }
  }

  const db = requireSupabase()
  const [sRes, hRes, lRes, tRes, wRes] = await Promise.all([
    db.from('study_sessions').select('*').eq('user_id', userId).eq('is_active', false),
    db.from('habits').select('*').eq('user_id', userId),
    db.from('habit_logs').select('*').eq('user_id', userId),
    db.from('tasks').select('*').eq('user_id', userId),
    db.from('workouts').select('*').eq('user_id', userId).eq('is_template', false),
  ])
  const firstErr = sRes.error || hRes.error || lRes.error || tRes.error || wRes.error
  if (firstErr) throw new Error(firstErr.message)

  return {
    sessions: (sRes.data ?? []) as StudySession[],
    habits: (hRes.data ?? []) as Habit[],
    habitLogs: (lRes.data ?? []) as HabitLog[],
    tasks: (tRes.data ?? []) as Task[],
    workouts: (wRes.data ?? []) as Workout[],
  }
}

export async function fetchStudyData(userId: string) {
  if (isGuestUser(userId)) {
    const db = readGuestDb()
    return {
      subjects: [...db.subjects].sort((a, b) => a.name.localeCompare(b.name)),
      sessions: [...db.study_sessions].sort((a, b) => {
        if (a.session_date !== b.session_date) return b.session_date.localeCompare(a.session_date)
        return b.created_at.localeCompare(a.created_at)
      }),
    }
  }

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
  if (isGuestUser(userId)) {
    const db = readGuestDb()
    return {
      habits: [...db.habits].sort((a, b) => a.created_at.localeCompare(b.created_at)),
      logs: [...db.habit_logs].sort((a, b) => b.log_date.localeCompare(a.log_date)),
    }
  }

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
  if (isGuestUser(userId)) {
    return sortTasks(readGuestDb().tasks)
  }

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
  if (isGuestUser(userId)) {
    const db = readGuestDb()
    const workouts = [...db.workouts].sort((a, b) => {
      if (a.workout_date !== b.workout_date) return b.workout_date.localeCompare(a.workout_date)
      return b.created_at.localeCompare(a.created_at)
    })
    return {
      workouts: buildDetailedWorkouts(workouts, db.exercises, db.workout_sets),
      bodyMetrics: [...db.body_metrics].sort((a, b) => a.metric_date.localeCompare(b.metric_date)),
    }
  }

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

  return {
    workouts: buildDetailedWorkouts(
      (workoutsRes.data ?? []) as Workout[],
      (exercisesRes.data ?? []) as Exercise[],
      (setsRes.data ?? []) as WorkoutSet[],
    ),
    bodyMetrics: (metricsRes.data ?? []) as BodyMetric[],
  }
}

// =============================================================================
// Profile Mutations
// =============================================================================

export async function updateProfile(
  userId: string,
  payload: Partial<
    Pick<
      Profile,
      'full_name' | 'timezone' | 'daily_study_target_minutes' | 'weekly_workout_target' | 'bio'
    >
  >,
): Promise<void> {
  if (isGuestUser(userId)) {
    updateGuestDb((db) => {
      db.profile = {
        ...db.profile,
        ...payload,
        updated_at: new Date().toISOString(),
      }
    })
    return
  }

  const db = requireSupabase()
  const { error } = await db.from('profiles').upsert({ id: userId, ...payload })
  if (error) throw new Error(error.message)
}

// =============================================================================
// Task Mutations
// =============================================================================

export interface TaskInput {
  title: string
  description: string | null
  due_date: string | null
  priority: TaskPriority
  category: string
  is_recurring: boolean
  recurrence_rule: RecurrenceRule
}

export async function createTask(userId: string, payload: TaskInput): Promise<void> {
  if (isGuestUser(userId)) {
    updateGuestDb((db) => {
      db.tasks.push({
        id: newGuestId(),
        user_id: userId,
        ...payload,
        status: 'pending',
        completed_at: null,
        created_at: new Date().toISOString(),
      })
    })
    return
  }
  const db = requireSupabase()
  const { error } = await db.from('tasks').insert({ ...payload, user_id: userId, status: 'pending' })
  if (error) throw new Error(error.message)
}

export async function updateTask(userId: string, taskId: string, payload: TaskInput): Promise<void> {
  if (isGuestUser(userId)) {
    updateGuestDb((db) => {
      const idx = db.tasks.findIndex((t) => t.id === taskId)
      if (idx !== -1) db.tasks[idx] = { ...db.tasks[idx], ...payload }
    })
    return
  }
  const db = requireSupabase()
  const { error } = await db.from('tasks').update(payload).eq('id', taskId).eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function deleteTask(userId: string, taskId: string): Promise<void> {
  if (isGuestUser(userId)) {
    updateGuestDb((db) => {
      db.tasks = db.tasks.filter((t) => t.id !== taskId)
    })
    return
  }
  const db = requireSupabase()
  const { error } = await db.from('tasks').delete().eq('id', taskId).eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function toggleTaskComplete(task: Task, todayKey: string): Promise<void> {
  const nextStatus = task.status === 'completed' ? 'pending' : 'completed'
  const completedAt = nextStatus === 'completed' ? new Date().toISOString() : null

  if (isGuestUser(task.user_id)) {
    updateGuestDb((db) => {
      const idx = db.tasks.findIndex((t) => t.id === task.id)
      if (idx !== -1) {
        db.tasks[idx] = { ...db.tasks[idx], status: nextStatus, completed_at: completedAt }
      }
      if (nextStatus === 'completed' && task.is_recurring && task.recurrence_rule !== 'none') {
        const baseDate = task.due_date || todayKey
        const delta =
          task.recurrence_rule === 'daily' ? 1 : task.recurrence_rule === 'weekly' ? 7 : 30
        db.tasks.push({
          id: newGuestId(),
          user_id: task.user_id,
          title: task.title,
          description: task.description,
          due_date: shiftDateKey(baseDate, delta),
          priority: task.priority,
          category: task.category,
          status: 'pending',
          is_recurring: true,
          recurrence_rule: task.recurrence_rule,
          completed_at: null,
          created_at: new Date().toISOString(),
        })
      }
    })
    return
  }

  const db = requireSupabase()
  const { error } = await db
    .from('tasks')
    .update({ status: nextStatus, completed_at: completedAt })
    .eq('id', task.id)
    .eq('user_id', task.user_id)

  if (error) throw new Error(error.message)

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

// =============================================================================
// Study Mutations
// =============================================================================

export async function startStudySession(
  userId: string,
  payload: { subject_id: string | null; session_date: string; started_at: string; notes: string | null },
): Promise<StudySession> {
  if (isGuestUser(userId)) {
    return updateGuestDb((db) => {
      db.study_sessions = db.study_sessions.filter((s) => !s.is_active)
      const session: StudySession = {
        id: newGuestId(),
        user_id: userId,
        subject_id: payload.subject_id,
        session_date: payload.session_date,
        started_at: payload.started_at,
        ended_at: null,
        duration_minutes: 0,
        notes: payload.notes,
        is_active: true,
        created_at: new Date().toISOString(),
      }
      db.study_sessions.push(session)
      return session
    })
  }

  const db = requireSupabase()
  const { data, error } = await db
    .from('study_sessions')
    .insert({
      user_id: userId,
      subject_id: payload.subject_id,
      session_date: payload.session_date,
      started_at: payload.started_at,
      duration_minutes: 0,
      notes: payload.notes,
      is_active: true,
    })
    .select()
    .single()
  if (error) throw new Error(error.message)
  return data as StudySession
}

export async function stopStudySession(
  userId: string,
  sessionId: string,
  payload: { ended_at: string; duration_minutes: number; notes: string | null; subject_id: string | null },
): Promise<void> {
  if (isGuestUser(userId)) {
    updateGuestDb((db) => {
      const idx = db.study_sessions.findIndex((s) => s.id === sessionId)
      if (idx !== -1) {
        db.study_sessions[idx] = { ...db.study_sessions[idx], ...payload, is_active: false }
      }
    })
    return
  }

  const db = requireSupabase()
  const { error } = await db
    .from('study_sessions')
    .update({ ...payload, is_active: false })
    .eq('id', sessionId)
    .eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function createManualStudySession(
  userId: string,
  payload: { subject_id: string | null; session_date: string; duration_minutes: number; notes: string | null },
): Promise<void> {
  if (isGuestUser(userId)) {
    updateGuestDb((db) => {
      db.study_sessions.push({
        id: newGuestId(),
        user_id: userId,
        subject_id: payload.subject_id,
        session_date: payload.session_date,
        started_at: null,
        ended_at: null,
        duration_minutes: payload.duration_minutes,
        notes: payload.notes,
        is_active: false,
        created_at: new Date().toISOString(),
      })
    })
    return
  }

  const db = requireSupabase()
  const { error } = await db.from('study_sessions').insert({
    user_id: userId,
    ...payload,
    is_active: false,
  })
  if (error) throw new Error(error.message)
}

export async function createSubject(
  userId: string,
  payload: { name: string; color: string; target_hours_weekly: number },
): Promise<void> {
  if (isGuestUser(userId)) {
    updateGuestDb((db) => {
      if (db.subjects.some((s) => s.name.toLowerCase() === payload.name.toLowerCase())) {
        throw new Error(`Subject "${payload.name}" already exists`)
      }
      db.subjects.push({
        id: newGuestId(),
        user_id: userId,
        ...payload,
        created_at: new Date().toISOString(),
      })
    })
    return
  }

  const db = requireSupabase()
  const { error } = await db.from('subjects').insert({ user_id: userId, ...payload })
  if (error) throw new Error(error.message)
}

export async function deleteStudyItem(
  userId: string,
  type: 'subject' | 'session',
  id: string,
): Promise<void> {
  if (isGuestUser(userId)) {
    updateGuestDb((db) => {
      if (type === 'subject') {
        db.subjects = db.subjects.filter((s) => s.id !== id)
        db.study_sessions = db.study_sessions.map((s) =>
          s.subject_id === id ? { ...s, subject_id: null } : s,
        )
      } else {
        db.study_sessions = db.study_sessions.filter((s) => s.id !== id)
      }
    })
    return
  }

  const db = requireSupabase()
  const table = type === 'subject' ? 'subjects' : 'study_sessions'
  const { error } = await db.from(table).delete().eq('id', id).eq('user_id', userId)
  if (error) throw new Error(error.message)
}

// =============================================================================
// Habit Mutations
// =============================================================================

export interface HabitInput {
  name: string
  description: string | null
  frequency: HabitFrequency
  color: string
}

export async function createHabit(userId: string, payload: HabitInput): Promise<void> {
  if (isGuestUser(userId)) {
    updateGuestDb((db) => {
      if (db.habits.some((h) => h.name.toLowerCase() === payload.name.toLowerCase())) {
        throw new Error(`Habit "${payload.name}" already exists`)
      }
      db.habits.push({ id: newGuestId(), user_id: userId, ...payload, created_at: new Date().toISOString() })
    })
    return
  }
  const db = requireSupabase()
  const { error } = await db.from('habits').insert({ ...payload, user_id: userId })
  if (error) throw new Error(error.message)
}

export async function updateHabit(userId: string, habitId: string, payload: HabitInput): Promise<void> {
  if (isGuestUser(userId)) {
    updateGuestDb((db) => {
      const idx = db.habits.findIndex((h) => h.id === habitId)
      if (idx !== -1) db.habits[idx] = { ...db.habits[idx], ...payload }
    })
    return
  }
  const db = requireSupabase()
  const { error } = await db.from('habits').update(payload).eq('id', habitId).eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function createManyHabits(userId: string, items: HabitInput[]): Promise<void> {
  if (items.length === 0) return
  if (isGuestUser(userId)) {
    updateGuestDb((db) => {
      const existing = new Set(db.habits.map((h) => h.name.toLowerCase()))
      const now = new Date().toISOString()
      for (const item of items) {
        if (!existing.has(item.name.toLowerCase())) {
          db.habits.push({ id: newGuestId(), user_id: userId, ...item, created_at: now })
          existing.add(item.name.toLowerCase())
        }
      }
    })
    return
  }
  const db = requireSupabase()
  const { error } = await db.from('habits').insert(items.map((h) => ({ ...h, user_id: userId })))
  if (error) throw new Error(error.message)
}

export async function deleteHabit(userId: string, habitId: string): Promise<void> {
  if (isGuestUser(userId)) {
    updateGuestDb((db) => {
      db.habits = db.habits.filter((h) => h.id !== habitId)
      db.habit_logs = db.habit_logs.filter((l) => l.habit_id !== habitId)
    })
    return
  }
  const db = requireSupabase()
  const { error } = await db.from('habits').delete().eq('id', habitId).eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function toggleHabitLog(
  userId: string,
  habitId: string,
  logDate: string,
  currentlyCompleted: boolean,
): Promise<void> {
  if (isGuestUser(userId)) {
    updateGuestDb((db) => {
      if (currentlyCompleted) {
        db.habit_logs = db.habit_logs.filter(
          (l) => !(l.habit_id === habitId && l.log_date === logDate),
        )
      } else {
        const exists = db.habit_logs.find(
          (l) => l.habit_id === habitId && l.log_date === logDate,
        )
        if (exists) {
          exists.completed = true
        } else {
          db.habit_logs.push({
            id: newGuestId(),
            user_id: userId,
            habit_id: habitId,
            log_date: logDate,
            completed: true,
            created_at: new Date().toISOString(),
          })
        }
      }
    })
    return
  }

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
      { user_id: userId, habit_id: habitId, log_date: logDate, completed: true },
      { onConflict: 'habit_id,log_date' },
    )
    if (error) throw new Error(error.message)
  }
}

// =============================================================================
// Fitness Mutations
// =============================================================================

export async function createWorkout(
  userId: string,
  payload: { name: string; workout_date: string; duration_minutes: number; notes: string | null; is_template: boolean },
): Promise<Workout> {
  if (isGuestUser(userId)) {
    return updateGuestDb((db) => {
      const created: Workout = {
        id: newGuestId(),
        user_id: userId,
        ...payload,
        created_at: new Date().toISOString(),
      }
      db.workouts.push(created)
      return created
    })
  }
  const db = requireSupabase()
  const { data, error } = await db
    .from('workouts')
    .insert({ user_id: userId, ...payload })
    .select()
    .single()
  if (error) throw new Error(error.message)
  return data as Workout
}

export async function cloneWorkoutTemplate(
  userId: string,
  template: WorkoutWithDetails,
  workoutDate: string,
): Promise<void> {
  if (isGuestUser(userId)) {
    updateGuestDb((db) => {
      const now = new Date().toISOString()
      const workoutId = newGuestId()
      db.workouts.push({
        id: workoutId,
        user_id: userId,
        name: template.name,
        workout_date: workoutDate,
        duration_minutes: template.duration_minutes,
        notes: template.notes,
        is_template: false,
        created_at: now,
      })
      for (const ex of template.exercises) {
        const exId = newGuestId()
        db.exercises.push({
          id: exId,
          user_id: userId,
          workout_id: workoutId,
          name: ex.name,
          muscle_group: ex.muscle_group,
          sort_order: ex.sort_order,
          created_at: now,
        })
        for (const s of ex.sets) {
          db.workout_sets.push({
            id: newGuestId(),
            user_id: userId,
            exercise_id: exId,
            set_number: s.set_number,
            reps: s.reps,
            weight_kg: s.weight_kg,
            completed: true,
            created_at: now,
          })
        }
      }
    })
    return
  }

  const db = requireSupabase()
  const { data: created, error: wErr } = await db
    .from('workouts')
    .insert({
      user_id: userId,
      name: template.name,
      workout_date: workoutDate,
      duration_minutes: template.duration_minutes,
      notes: template.notes,
      is_template: false,
    })
    .select()
    .single()
  if (wErr) throw new Error(wErr.message)

  for (const ex of template.exercises) {
    const { data: exCreated, error: eErr } = await db
      .from('exercises')
      .insert({
        user_id: userId,
        workout_id: created.id,
        name: ex.name,
        muscle_group: ex.muscle_group,
        sort_order: ex.sort_order,
      })
      .select()
      .single()
    if (eErr) throw new Error(eErr.message)
    if (ex.sets.length > 0) {
      await db.from('workout_sets').insert(
        ex.sets.map((s) => ({
          user_id: userId,
          exercise_id: exCreated.id,
          set_number: s.set_number,
          reps: s.reps,
          weight_kg: s.weight_kg,
          completed: true,
        })),
      )
    }
  }
}

export async function addExerciseWithSets(
  userId: string,
  workoutId: string,
  payload: {
    name: string
    muscle_group: string
    sort_order: number
    sets: Array<{ set_number: number; reps: number; weight_kg: number }>
  },
): Promise<void> {
  if (isGuestUser(userId)) {
    updateGuestDb((db) => {
      const now = new Date().toISOString()
      const exId = newGuestId()
      db.exercises.push({
        id: exId,
        user_id: userId,
        workout_id: workoutId,
        name: payload.name,
        muscle_group: payload.muscle_group,
        sort_order: payload.sort_order,
        created_at: now,
      })
      for (const s of payload.sets) {
        db.workout_sets.push({
          id: newGuestId(),
          user_id: userId,
          exercise_id: exId,
          set_number: s.set_number,
          reps: s.reps,
          weight_kg: s.weight_kg,
          completed: true,
          created_at: now,
        })
      }
    })
    return
  }

  const db = requireSupabase()
  const { data: exData, error: exErr } = await db
    .from('exercises')
    .insert({
      user_id: userId,
      workout_id: workoutId,
      name: payload.name,
      muscle_group: payload.muscle_group,
      sort_order: payload.sort_order,
    })
    .select()
    .single()
  if (exErr) throw new Error(exErr.message)

  const { error: setErr } = await db.from('workout_sets').insert(
    payload.sets.map((s) => ({
      user_id: userId,
      exercise_id: exData.id,
      set_number: s.set_number,
      reps: s.reps,
      weight_kg: s.weight_kg,
      completed: true,
    })),
  )
  if (setErr) throw new Error(setErr.message)
}

export async function upsertBodyMetric(
  userId: string,
  payload: { metric_date: string; weight_kg: number; notes: string | null },
): Promise<void> {
  if (isGuestUser(userId)) {
    updateGuestDb((db) => {
      const idx = db.body_metrics.findIndex((m) => m.metric_date === payload.metric_date)
      if (idx !== -1) {
        db.body_metrics[idx] = { ...db.body_metrics[idx], ...payload }
      } else {
        db.body_metrics.push({
          id: newGuestId(),
          user_id: userId,
          ...payload,
          created_at: new Date().toISOString(),
        })
      }
    })
    return
  }

  const db = requireSupabase()
  const { error } = await db
    .from('body_metrics')
    .upsert({ user_id: userId, ...payload }, { onConflict: 'user_id,metric_date' })
  if (error) throw new Error(error.message)
}

export async function deleteFitnessItem(
  userId: string,
  type: 'workout' | 'exercise' | 'metric',
  id: string,
): Promise<void> {
  if (isGuestUser(userId)) {
    updateGuestDb((db) => {
      if (type === 'workout') {
        const exIds = new Set(db.exercises.filter((e) => e.workout_id === id).map((e) => e.id))
        db.workouts = db.workouts.filter((w) => w.id !== id)
        db.exercises = db.exercises.filter((e) => e.workout_id !== id)
        db.workout_sets = db.workout_sets.filter((s) => !exIds.has(s.exercise_id))
      } else if (type === 'exercise') {
        db.exercises = db.exercises.filter((e) => e.id !== id)
        db.workout_sets = db.workout_sets.filter((s) => s.exercise_id !== id)
      } else {
        db.body_metrics = db.body_metrics.filter((m) => m.id !== id)
      }
    })
    return
  }

  const db = requireSupabase()
  const table = type === 'workout' ? 'workouts' : type === 'exercise' ? 'exercises' : 'body_metrics'
  const { error } = await db.from(table).delete().eq('id', id).eq('user_id', userId)
  if (error) throw new Error(error.message)
}
