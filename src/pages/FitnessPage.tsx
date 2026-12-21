import { useCallback, useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  Dumbbell,
  Plus,
  Scale,
  Trash2,
  Trophy,
  TrendingUp,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useAuth } from '../contexts/AuthContext'
import { requireSupabase } from '../lib/supabase'
import { formatDateKey, getLastNDaysKeys, getTodayKey, shiftDateKey } from '../lib/date'
import { fetchFitnessData } from '../lib/queries'
import { CHART_AXIS_TICK, CHART_GRID_COLOR, CHART_TOOLTIP_STYLE } from '../lib/charts'
import { GlassCard } from '../components/ui/GlassCard'
import { Button } from '../components/ui/Button'
import { Field, Input, Select, Textarea } from '../components/ui/FormControls'
import { ConfirmDialog, Modal } from '../components/ui/Modal'
import {
  Badge,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatCard,
} from '../components/ui/Feedback'
import { useToast } from '../components/ui/Toast'
import type { BodyMetric, WorkoutWithDetails } from '../types/database'

const workoutSchema = z.object({
  name: z.string().trim().min(1, 'Workout name required').max(100),
  workout_date: z.string().min(10, 'Select a date'),
  duration_minutes: z.number().int().min(1, 'At least 1 minute').max(600),
  notes: z.string().max(500).optional(),
  is_template: z.boolean().optional(),
})

const metricSchema = z.object({
  metric_date: z.string().min(10),
  weight_kg: z.number().min(20, 'Enter valid weight').max(350),
  notes: z.string().max(240).optional(),
})

const MUSCLE_GROUPS = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Cardio', 'Full Body']

interface DraftSet {
  reps: string
  weight_kg: string
}

export function FitnessPage() {
  const { user, profile, timezone } = useAuth()
  const toast = useToast()
  const todayKey = getTodayKey(timezone)

  const [workouts, setWorkouts] = useState<WorkoutWithDetails[]>([])
  const [bodyMetrics, setBodyMetrics] = useState<BodyMetric[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedExerciseName, setSelectedExerciseName] = useState('')

  // Modals
  const [workoutModal, setWorkoutModal] = useState(false)
  const [metricModal, setMetricModal] = useState(false)
  const [exerciseTargetWorkout, setExerciseTargetWorkout] = useState<WorkoutWithDetails | null>(null)
  const [exerciseName, setExerciseName] = useState('')
  const [muscleGroup, setMuscleGroup] = useState('Chest')
  const [draftSets, setDraftSets] = useState<DraftSet[]>([
    { reps: '10', weight_kg: '40' },
    { reps: '10', weight_kg: '40' },
    { reps: '8', weight_kg: '45' },
  ])
  const [savingExercise, setSavingExercise] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'workout' | 'exercise' | 'metric'
    id: string
    label: string
  } | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  const workoutForm = useForm<z.infer<typeof workoutSchema>>({
    resolver: zodResolver(workoutSchema),
    defaultValues: { name: '', workout_date: todayKey, duration_minutes: 60, notes: '', is_template: false },
  })

  const metricForm = useForm<z.infer<typeof metricSchema>>({
    resolver: zodResolver(metricSchema),
    defaultValues: { metric_date: todayKey, weight_kg: 70, notes: '' },
  })

  const loadData = useCallback(async () => {
    if (!user) return
    setLoading(true)
    setError(null)
    try {
      const data = await fetchFitnessData(user.id)
      setWorkouts(data.workouts)
      setBodyMetrics(data.bodyMetrics)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load fitness data.')
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const onCreateWorkout = async (values: z.infer<typeof workoutSchema>) => {
    if (!user) return
    try {
      const db = requireSupabase()
      const { error: err } = await db.from('workouts').insert({
        user_id: user.id,
        name: values.name,
        workout_date: values.workout_date,
        duration_minutes: values.duration_minutes,
        notes: values.notes?.trim() || null,
        is_template: Boolean(values.is_template),
      })
      if (err) throw new Error(err.message)
      toast.success(values.is_template ? 'Routine template created' : 'Workout logged — add exercises below')
      setWorkoutModal(false)
      workoutForm.reset({ name: '', workout_date: todayKey, duration_minutes: 60, notes: '', is_template: false })
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create workout')
    }
  }

  const startFromTemplate = async (template: WorkoutWithDetails) => {
    if (!user) return
    try {
      const db = requireSupabase()
      const { data: created, error: wErr } = await db
        .from('workouts')
        .insert({
          user_id: user.id,
          name: template.name,
          workout_date: todayKey,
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
            user_id: user.id,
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
              user_id: user.id,
              exercise_id: exCreated.id,
              set_number: s.set_number,
              reps: s.reps,
              weight_kg: s.weight_kg,
              completed: true,
            })),
          )
        }
      }
      toast.success(`Started "${template.name}" for today`)
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not clone routine')
    }
  }

  const handleSaveExercise = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || !exerciseTargetWorkout) return
    if (!exerciseName.trim()) {
      toast.error('Enter an exercise name')
      return
    }
    const validSets = draftSets
      .map((s, i) => ({
        set_number: i + 1,
        reps: Math.max(0, Math.round(Number(s.reps) || 0)),
        weight_kg: Math.max(0, Number(s.weight_kg) || 0),
      }))
      .filter((s) => s.reps > 0 || s.weight_kg > 0)

    if (validSets.length === 0) {
      toast.error('Add at least one set with reps or weight')
      return
    }

    setSavingExercise(true)
    try {
      const db = requireSupabase()
      const { data: exData, error: exErr } = await db
        .from('exercises')
        .insert({
          user_id: user.id,
          workout_id: exerciseTargetWorkout.id,
          name: exerciseName.trim(),
          muscle_group: muscleGroup,
          sort_order: exerciseTargetWorkout.exercises.length,
        })
        .select()
        .single()
      if (exErr) throw new Error(exErr.message)

      const { error: setErr } = await db.from('workout_sets').insert(
        validSets.map((s) => ({
          user_id: user.id,
          exercise_id: exData.id,
          set_number: s.set_number,
          reps: s.reps,
          weight_kg: s.weight_kg,
          completed: true,
        })),
      )
      if (setErr) throw new Error(setErr.message)

      toast.success(`Saved ${exerciseName.trim()} (${validSets.length} sets)`)
      setExerciseTargetWorkout(null)
      setExerciseName('')
      setDraftSets([
        { reps: '10', weight_kg: '40' },
        { reps: '10', weight_kg: '40' },
      ])
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save exercise')
    } finally {
      setSavingExercise(false)
    }
  }

  const onSaveBodyMetric = async (values: z.infer<typeof metricSchema>) => {
    if (!user) return
    try {
      const db = requireSupabase()
      const { error: err } = await db.from('body_metrics').upsert(
        {
          user_id: user.id,
          metric_date: values.metric_date,
          weight_kg: values.weight_kg,
          notes: values.notes?.trim() || null,
        },
        { onConflict: 'user_id,metric_date' },
      )
      if (err) throw new Error(err.message)
      toast.success(`Logged ${values.weight_kg} kg`)
      setMetricModal(false)
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to log body weight')
    }
  }

  const handleConfirmDelete = async () => {
    if (!user || !deleteTarget) return
    setDeleteLoading(true)
    try {
      const db = requireSupabase()
      const table =
        deleteTarget.type === 'workout'
          ? 'workouts'
          : deleteTarget.type === 'exercise'
            ? 'exercises'
            : 'body_metrics'
      const { error: err } = await db.from(table).delete().eq('id', deleteTarget.id).eq('user_id', user.id)
      if (err) throw new Error(err.message)
      toast.success('Removed successfully')
      setDeleteTarget(null)
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed')
    } finally {
      setDeleteLoading(false)
    }
  }

  const loggedWorkouts = useMemo(() => workouts.filter((w) => !w.is_template), [workouts])
  const templates = useMemo(() => workouts.filter((w) => w.is_template), [workouts])

  const analytics = useMemo(() => {
    const last7 = new Set(getLastNDaysKeys(7, todayKey))
    const weeklyCount = loggedWorkouts.filter((w) => last7.has(w.workout_date)).length

    // Personal records map: exercise name -> max weight_kg
    const prMap = new Map<string, { maxWeight: number; reps: number; date: string }>()
    const exerciseNames = new Set<string>()
    for (const w of loggedWorkouts) {
      for (const ex of w.exercises) {
        const key = ex.name.trim()
        exerciseNames.add(key)
        for (const s of ex.sets) {
          const wt = Number(s.weight_kg)
          const existing = prMap.get(key)
          if (!existing || wt > existing.maxWeight) {
            prMap.set(key, { maxWeight: wt, reps: s.reps, date: w.workout_date })
          }
        }
      }
    }

    const prs = Array.from(prMap.entries())
      .map(([name, info]) => ({ name, ...info }))
      .sort((a, b) => b.maxWeight - a.maxWeight)

    // Weekly frequency chart over last 4 weeks
    const freqBuckets = [3, 2, 1, 0].map((weeksAgo) => {
      const keys = new Set(getLastNDaysKeys(7, shiftDateKey(todayKey, -(weeksAgo * 7))))
      const count = loggedWorkouts.filter((w) => keys.has(w.workout_date)).length
      return { week: weeksAgo === 0 ? 'This wk' : `${weeksAgo}w ago`, workouts: count }
    })

    // Body weight progression
    const weightSeries = bodyMetrics.map((m) => ({
      date: formatDateKey(m.metric_date, 'd MMM'),
      weight: Number(m.weight_kg),
    }))

    // Exercise progression
    const targetEx = selectedExerciseName || Array.from(exerciseNames)[0] || ''
    const progression: Array<{ date: string; maxWeight: number }> = []
    if (targetEx) {
      const chrono = [...loggedWorkouts].sort((a, b) => a.workout_date.localeCompare(b.workout_date))
      for (const w of chrono) {
        const matches = w.exercises.filter((e) => e.name.toLowerCase() === targetEx.toLowerCase())
        if (matches.length === 0) continue
        const top = Math.max(
          ...matches.flatMap((m) => m.sets.map((s) => Number(s.weight_kg))),
          0,
        )
        progression.push({ date: formatDateKey(w.workout_date, 'd MMM'), maxWeight: top })
      }
    }

    return {
      weeklyCount,
      prs,
      exerciseNames: Array.from(exerciseNames).sort(),
      targetEx,
      freqBuckets,
      weightSeries,
      progression,
    }
  }, [loggedWorkouts, bodyMetrics, todayKey, selectedExerciseName])

  const latestWeight = bodyMetrics.length > 0 ? Number(bodyMetrics[bodyMetrics.length - 1].weight_kg) : null
  const weeklyTarget = profile?.weekly_workout_target ?? 4

  if (loading) return <LoadingState label="Loading Fitness Hub..." />

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fitness Hub"
        subtitle="Log routines, sets, reps, personal records, and body-weight progression."
        action={
          <>
            <Button variant="secondary" size="sm" onClick={() => setMetricModal(true)}>
              <Scale className="h-3.5 w-3.5" />
              Log Body Weight
            </Button>
            <Button size="sm" onClick={() => setWorkoutModal(true)}>
              <Plus className="h-3.5 w-3.5" />
              New Workout / Routine
            </Button>
          </>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="This Week"
          value={`${analytics.weeklyCount} / ${weeklyTarget}`}
          sublabel="Workout consistency goal"
          icon={Dumbbell}
          accent="purple"
        />
        <StatCard
          label="Total Workouts"
          value={loggedWorkouts.length}
          sublabel={`${templates.length} saved routines`}
          icon={TrendingUp}
          accent="blue"
        />
        <StatCard
          label="Personal Records"
          value={analytics.prs.length}
          sublabel="Tracked exercises"
          icon={Trophy}
          accent="amber"
        />
        <StatCard
          label="Body Weight"
          value={latestWeight !== null ? `${latestWeight.toFixed(1)} kg` : '—'}
          sublabel={`${bodyMetrics.length} weigh-ins recorded`}
          icon={Scale}
          accent="emerald"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <GlassCard>
          <h2 className="text-sm font-semibold text-white">Workout Frequency</h2>
          <p className="text-xs text-slate-400 mb-4">Sessions completed per week</p>
          {loggedWorkouts.length === 0 ? (
            <EmptyState
              icon={Dumbbell}
              title="No workouts logged"
              description="Log a workout to visualize weekly consistency."
            />
          ) : (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.freqBuckets} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid stroke={CHART_GRID_COLOR} vertical={false} />
                  <XAxis dataKey="week" tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Bar dataKey="workouts" name="Workouts" fill="#8b5cf6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </GlassCard>

        <GlassCard>
          <h2 className="text-sm font-semibold text-white">Body-Weight Trend</h2>
          <p className="text-xs text-slate-400 mb-4">Measured in kilograms (kg)</p>
          {analytics.weightSeries.length === 0 ? (
            <EmptyState
              icon={Scale}
              title="No weigh-ins yet"
              description="Record your body weight to track progression over time."
            />
          ) : (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={analytics.weightSeries} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke={CHART_GRID_COLOR} vertical={false} />
                  <XAxis dataKey="date" tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                  <YAxis domain={['auto', 'auto']} tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Line type="monotone" dataKey="weight" name="Weight (kg)" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </GlassCard>

        <GlassCard>
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Exercise Progression</h2>
              <p className="text-xs text-slate-400">Top working weight (kg)</p>
            </div>
            {analytics.exerciseNames.length > 0 && (
              <Select
                value={analytics.targetEx}
                onChange={(e) => setSelectedExerciseName(e.target.value)}
                className="h-8 text-xs w-36"
                aria-label="Select exercise for chart"
              >
                {analytics.exerciseNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </Select>
            )}
          </div>
          {analytics.progression.length === 0 ? (
            <EmptyState
              icon={TrendingUp}
              title="No exercise data"
              description="Add exercises and sets to a workout to plot progression."
            />
          ) : (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={analytics.progression} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke={CHART_GRID_COLOR} vertical={false} />
                  <XAxis dataKey="date" tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                  <YAxis domain={['auto', 'auto']} tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Line type="monotone" dataKey="maxWeight" name="Max kg" stroke="#38bdf8" strokeWidth={2.5} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </GlassCard>
      </div>

      {/* Saved Routines */}
      {templates.length > 0 && (
        <GlassCard>
          <h2 className="text-sm font-semibold text-white mb-3">Saved Workout Routines</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="p-4 rounded-xl bg-slate-900/45 border border-white/8 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-medium text-white">{tpl.name}</h3>
                    <Badge tone="purple">Routine</Badge>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    {tpl.exercises.length} exercises • ~{tpl.duration_minutes}m
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" onClick={() => startFromTemplate(tpl)}>
                    Start Today
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setExerciseTargetWorkout(tpl)}
                  >
                    + Exercise
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 ml-auto hover:text-rose-400"
                    onClick={() => setDeleteTarget({ type: 'workout', id: tpl.id, label: tpl.name })}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      )}

      {/* Personal Records & Workout History */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <GlassCard>
          <h2 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" />
            Personal Records
          </h2>
          {analytics.prs.length === 0 ? (
            <EmptyState
              icon={Trophy}
              title="No PRs yet"
              description="Record sets with weight in kg to automatically track your personal bests."
            />
          ) : (
            <ul className="space-y-2.5">
              {analytics.prs.slice(0, 10).map((pr) => (
                <li
                  key={pr.name}
                  className="flex items-center justify-between p-3 rounded-xl bg-slate-900/40 border border-white/6"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">{pr.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {pr.reps} reps • {formatDateKey(pr.date, 'd MMM yyyy')}
                    </p>
                  </div>
                  <Badge tone="amber" className="tabular-nums font-semibold">
                    {pr.maxWeight} kg
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>

        <GlassCard className="xl:col-span-2">
          <h2 className="text-sm font-semibold text-white mb-4">Workout History</h2>
          {loggedWorkouts.length === 0 ? (
            <EmptyState
              icon={Dumbbell}
              title="No workouts recorded yet"
              description="Click 'New Workout / Routine' to log your first gym session and record sets."
              action={
                <Button size="sm" variant="secondary" onClick={() => setWorkoutModal(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  Log first workout
                </Button>
              }
            />
          ) : (
            <div className="space-y-3">
              {loggedWorkouts.map((w) => (
                <div
                  key={w.id}
                  className="p-4 rounded-xl bg-slate-900/45 border border-white/6 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-white">{w.name}</h3>
                      <p className="text-xs text-slate-400">
                        {formatDateKey(w.workout_date, 'EEE, d MMM yyyy')} • {w.duration_minutes} mins
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setExerciseTargetWorkout(w)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Exercise
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 hover:text-rose-400"
                        aria-label={`Delete ${w.name}`}
                        onClick={() => setDeleteTarget({ type: 'workout', id: w.id, label: w.name })}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  {w.exercises.length > 0 && (
                    <div className="space-y-2 pt-1 border-t border-white/6">
                      {w.exercises.map((ex) => (
                        <div key={ex.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-slate-200">{ex.name}</span>
                            <Badge tone="neutral">{ex.muscle_group}</Badge>
                            <span className="text-slate-400 tabular-nums">
                              {ex.sets.map((s) => `${s.weight_kg}kg×${s.reps}`).join('  •  ')}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'exercise', id: ex.id, label: ex.name })}
                            className="text-slate-500 hover:text-rose-400 cursor-pointer"
                            aria-label={`Remove ${ex.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      </div>

      {/* Create Workout / Routine Modal */}
      <Modal
        open={workoutModal}
        onClose={() => setWorkoutModal(false)}
        title="New Workout or Routine"
        size="sm"
      >
        <form onSubmit={workoutForm.handleSubmit(onCreateWorkout)} className="space-y-4">
          <Field label="Workout Name" htmlFor="wo-name" error={workoutForm.formState.errors.name?.message}>
            <Input id="wo-name" placeholder="Push Day A" {...workoutForm.register('name')} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date" htmlFor="wo-date">
              <Input id="wo-date" type="date" {...workoutForm.register('workout_date')} />
            </Field>
            <Field label="Duration (mins)" htmlFor="wo-dur">
              <Input id="wo-dur" type="number" min="1" max="600" {...workoutForm.register('duration_minutes', { valueAsNumber: true })} />
            </Field>
          </div>
          <Field label="Notes" htmlFor="wo-notes">
            <Textarea id="wo-notes" placeholder="Energy level, focus areas..." {...workoutForm.register('notes')} />
          </Field>
          <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              className="rounded border-slate-600 bg-slate-900 accent-violet-500"
              {...workoutForm.register('is_template')}
            />
            Save as reusable workout routine template
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setWorkoutModal(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={workoutForm.formState.isSubmitting}>
              Save
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Exercise & Sets Modal */}
      <Modal
        open={Boolean(exerciseTargetWorkout)}
        onClose={() => setExerciseTargetWorkout(null)}
        title={`Add Exercise to ${exerciseTargetWorkout?.name ?? ''}`}
        description="Log each set with reps and weight in kilograms."
      >
        <form onSubmit={handleSaveExercise} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Exercise Name" htmlFor="ex-name">
              <Input
                id="ex-name"
                placeholder="Barbell Bench Press"
                value={exerciseName}
                onChange={(e) => setExerciseName(e.target.value)}
              />
            </Field>
            <Field label="Muscle Group" htmlFor="ex-mg">
              <Select id="ex-mg" value={muscleGroup} onChange={(e) => setMuscleGroup(e.target.value)}>
                {MUSCLE_GROUPS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">Sets</span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() =>
                  setDraftSets((prev) => [
                    ...prev,
                    prev[prev.length - 1] ? { ...prev[prev.length - 1] } : { reps: '10', weight_kg: '20' },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                Add Set
              </Button>
            </div>
            <div className="space-y-2">
              {draftSets.map((s, idx) => (
                <div key={idx} className="grid grid-cols-[44px_1fr_1fr_36px] gap-2 items-center">
                  <span className="text-xs text-slate-400 tabular-nums">Set {idx + 1}</span>
                  <Input
                    type="number"
                    min="0"
                    step="0.5"
                    placeholder="kg"
                    value={s.weight_kg}
                    onChange={(e) =>
                      setDraftSets((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, weight_kg: e.target.value } : row)),
                      )
                    }
                  />
                  <Input
                    type="number"
                    min="0"
                    placeholder="Reps"
                    value={s.reps}
                    onChange={(e) =>
                      setDraftSets((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, reps: e.target.value } : row)),
                      )
                    }
                  />
                  <button
                    type="button"
                    disabled={draftSets.length <= 1}
                    onClick={() => setDraftSets((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-slate-500 hover:text-rose-400 disabled:opacity-30 cursor-pointer"
                    aria-label="Remove set"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <div className="grid grid-cols-[44px_1fr_1fr_36px] gap-2 text-[10px] text-slate-500">
                <span />
                <span>Weight (kg)</span>
                <span>Reps</span>
                <span />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setExerciseTargetWorkout(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={savingExercise}>
              Save Exercise
            </Button>
          </div>
        </form>
      </Modal>

      {/* Body Weight Modal */}
      <Modal open={metricModal} onClose={() => setMetricModal(false)} title="Log Body Weight" size="sm">
        <form onSubmit={metricForm.handleSubmit(onSaveBodyMetric)} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date" htmlFor="bm-date">
              <Input id="bm-date" type="date" {...metricForm.register('metric_date')} />
            </Field>
            <Field
              label="Weight (kg)"
              htmlFor="bm-weight"
              error={metricForm.formState.errors.weight_kg?.message}
            >
              <Input id="bm-weight" type="number" step="0.1" {...metricForm.register('weight_kg', { valueAsNumber: true })} />
            </Field>
          </div>
          <Field label="Notes" htmlFor="bm-notes">
            <Input id="bm-notes" placeholder="Morning fasted check-in..." {...metricForm.register('notes')} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setMetricModal(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={metricForm.formState.isSubmitting}>
              Save Weight
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.type}?`}
        description={`This will permanently delete "${deleteTarget?.label}".`}
        loading={deleteLoading}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}
