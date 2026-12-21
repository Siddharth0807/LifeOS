import { useCallback, useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  CalendarCheck2,
  Check,
  Flame,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Trophy,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { requireSupabase } from '../lib/supabase'
import {
  calculateHabitStreaks,
  formatDateKey,
  getLastNDaysKeys,
  getTodayKey,
} from '../lib/date'
import { fetchHabitData, toggleHabitLog } from '../lib/queries'
import { SUBJECT_COLORS } from '../lib/charts'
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
import { cn } from '../lib/cn'
import type { Habit, HabitFrequency, HabitLog } from '../types/database'

const habitSchema = z.object({
  name: z.string().trim().min(1, 'Habit name required').max(80),
  description: z.string().max(240).optional(),
  frequency: z.enum(['daily', 'weekdays', 'weekends', 'weekly']),
  color: z.string().min(4),
})

type HabitFormValues = z.infer<typeof habitSchema>

const STARTER_HABITS: Array<{
  name: string
  description: string
  frequency: HabitFrequency
  color: string
}> = [
  { name: 'Study', description: 'Focused deep-work study block', frequency: 'daily', color: '#3b82f6' },
  { name: 'Gym', description: 'Strength or cardio training session', frequency: 'weekdays', color: '#8b5cf6' },
  { name: 'Reading', description: 'Read 20+ pages of a book', frequency: 'daily', color: '#38bdf8' },
  { name: 'Drinking water', description: 'Hit daily hydration target (3L)', frequency: 'daily', color: '#14b8a6' },
  { name: 'Sleep routine', description: 'Wind down and sleep on schedule', frequency: 'daily', color: '#10b981' },
]

export function HabitsPage() {
  const { user, timezone } = useAuth()
  const toast = useToast()
  const todayKey = getTodayKey(timezone)

  const [habits, setHabits] = useState<Habit[]>([])
  const [logs, setLogs] = useState<HabitLog[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [seeding, setSeeding] = useState(false)
  const [selectedDate, setSelectedDate] = useState(todayKey)

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Habit | null>(null)
  const [deleting, setDeleting] = useState<Habit | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<HabitFormValues>({
    resolver: zodResolver(habitSchema),
    defaultValues: { name: '', description: '', frequency: 'daily', color: '#8b5cf6' },
  })

  const loadData = useCallback(async () => {
    if (!user) return
    setLoading(true)
    setError(null)
    try {
      const data = await fetchHabitData(user.id)
      setHabits(data.habits)
      setLogs(data.logs)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load habits.')
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const openCreate = () => {
    setEditing(null)
    reset({ name: '', description: '', frequency: 'daily', color: '#8b5cf6' })
    setModalOpen(true)
  }

  const openEdit = (h: Habit) => {
    setEditing(h)
    reset({
      name: h.name,
      description: h.description ?? '',
      frequency: h.frequency,
      color: h.color,
    })
    setModalOpen(true)
  }

  const onSubmit = async (values: HabitFormValues) => {
    if (!user) return
    try {
      const db = requireSupabase()
      const payload = {
        name: values.name,
        description: values.description?.trim() || null,
        frequency: values.frequency,
        color: values.color,
      }
      if (editing) {
        const { error: err } = await db
          .from('habits')
          .update(payload)
          .eq('id', editing.id)
          .eq('user_id', user.id)
        if (err) throw new Error(err.message)
        toast.success('Habit updated')
      } else {
        const { error: err } = await db.from('habits').insert({ ...payload, user_id: user.id })
        if (err) throw new Error(err.message)
        toast.success('Habit created')
      }
      setModalOpen(false)
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save habit')
    }
  }

  const loadStarterHabits = async () => {
    if (!user) return
    setSeeding(true)
    try {
      const db = requireSupabase()
      const existingNames = new Set(habits.map((h) => h.name.toLowerCase()))
      const toInsert = STARTER_HABITS.filter((h) => !existingNames.has(h.name.toLowerCase())).map(
        (h) => ({ ...h, user_id: user.id }),
      )
      if (toInsert.length === 0) {
        toast.info('All starter habits already exist')
        return
      }
      const { error: err } = await db.from('habits').insert(toInsert)
      if (err) throw new Error(err.message)
      toast.success(`Added ${toInsert.length} starter habits`)
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load starter habits')
    } finally {
      setSeeding(false)
    }
  }

  const handleToggle = async (habitId: string, dateKey: string, completed: boolean) => {
    if (!user) return
    try {
      await toggleHabitLog(user.id, habitId, dateKey, completed)
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update habit log')
    }
  }

  const handleDelete = async () => {
    if (!user || !deleting) return
    setDeleteLoading(true)
    try {
      const db = requireSupabase()
      const { error: err } = await db
        .from('habits')
        .delete()
        .eq('id', deleting.id)
        .eq('user_id', user.id)
      if (err) throw new Error(err.message)
      toast.success('Habit deleted')
      setDeleting(null)
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed')
    } finally {
      setDeleteLoading(false)
    }
  }

  const computed = useMemo(() => {
    const last7 = getLastNDaysKeys(7, todayKey)
    const last30 = getLastNDaysKeys(30, todayKey)

    const logsByHabit = new Map<string, Set<string>>()
    const countByDate = new Map<string, number>()

    for (const log of logs) {
      if (!log.completed) continue
      const set = logsByHabit.get(log.habit_id) ?? new Set<string>()
      set.add(log.log_date)
      logsByHabit.set(log.habit_id, set)
      countByDate.set(log.log_date, (countByDate.get(log.log_date) ?? 0) + 1)
    }

    const habitStats = habits.map((habit) => {
      const completedSet = logsByHabit.get(habit.id) ?? new Set<string>()
      const streaks = calculateHabitStreaks(completedSet, todayKey, habit.frequency)
      const last7Done = last7.filter((k) => completedSet.has(k)).length
      const weeklyRate = Math.round((last7Done / 7) * 100)
      return {
        habit,
        completedSet,
        currentStreak: streaks.current,
        bestStreak: streaks.best,
        weeklyRate,
        completedSelectedDate: completedSet.has(selectedDate),
      }
    })

    const todayDoneCount = habits.filter((h) => logsByHabit.get(h.id)?.has(todayKey)).length
    const todayRate = habits.length > 0 ? Math.round((todayDoneCount / habits.length) * 100) : 0
    const overallBest = habitStats.reduce((max, s) => Math.max(max, s.bestStreak), 0)
    const activeStreakMax = habitStats.reduce((max, s) => Math.max(max, s.currentStreak), 0)
    const avgWeeklyRate =
      habitStats.length > 0
        ? Math.round(habitStats.reduce((sum, s) => sum + s.weeklyRate, 0) / habitStats.length)
        : 0

    const heatmapDays = last30.map((key) => {
      const done = countByDate.get(key) ?? 0
      const ratio = habits.length > 0 ? done / habits.length : 0
      return { key, done, ratio }
    })

    return {
      last7,
      habitStats,
      todayDoneCount,
      todayRate,
      overallBest,
      activeStreakMax,
      avgWeeklyRate,
      heatmapDays,
    }
  }, [habits, logs, todayKey, selectedDate])

  if (loading) return <LoadingState label="Loading Habit Tracker..." />

  return (
    <div className="space-y-6">
      <PageHeader
        title="Habit Tracker"
        subtitle="Build lasting consistency with duplicate-safe daily logs, honest streaks, and a 30-day heatmap."
        action={
          <>
            <Button variant="outline" size="sm" loading={seeding} onClick={loadStarterHabits}>
              <Sparkles className="h-3.5 w-3.5 text-violet-400" />
              Load Starter Habits
            </Button>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              New Habit
            </Button>
          </>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Completed Today"
          value={habits.length > 0 ? `${computed.todayDoneCount} / ${habits.length}` : '0'}
          sublabel={`${computed.todayRate}% daily completion`}
          icon={CalendarCheck2}
          accent="emerald"
        />
        <StatCard
          label="Weekly Rate"
          value={`${computed.avgWeeklyRate}%`}
          sublabel="Average over last 7 days"
          icon={CalendarCheck2}
          accent="sky"
        />
        <StatCard
          label="Active Top Streak"
          value={`${computed.activeStreakMax}d`}
          sublabel="Missed days reset streak"
          icon={Flame}
          accent="amber"
        />
        <StatCard
          label="Best Streak"
          value={`${computed.overallBest}d`}
          sublabel="All-time personal record"
          icon={Trophy}
          accent="purple"
        />
      </div>

      {/* 30-Day Monthly Heatmap */}
      <GlassCard>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-white">30-Day Consistency Heatmap</h2>
            <p className="text-xs text-slate-400">
              Click any date cell to inspect or toggle logs for that day
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span>Less</span>
            <span className="h-3 w-3 rounded bg-slate-800/80 border border-white/5" />
            <span className="h-3 w-3 rounded bg-blue-500/30" />
            <span className="h-3 w-3 rounded bg-blue-500/60" />
            <span className="h-3 w-3 rounded bg-violet-500/80" />
            <span className="h-3 w-3 rounded bg-emerald-400" />
            <span>More</span>
          </div>
        </div>

        <div className="grid grid-cols-6 sm:grid-cols-10 lg:grid-cols-15 gap-2">
          {computed.heatmapDays.map(({ key, done, ratio }) => {
            const bg =
              done === 0
                ? 'bg-slate-900/65 border-white/6'
                : ratio < 0.35
                  ? 'bg-blue-500/25 border-blue-400/25'
                  : ratio < 0.7
                    ? 'bg-blue-500/55 border-blue-400/40'
                    : ratio < 1
                      ? 'bg-violet-500/70 border-violet-400/50'
                      : 'bg-emerald-500/85 border-emerald-300/60'
            const isSelected = key === selectedDate
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedDate(key)}
                title={`${formatDateKey(key, 'EEE, d MMM')}: ${done}/${habits.length} completed`}
                className={cn(
                  'aspect-square rounded-lg border flex flex-col items-center justify-center transition-all cursor-pointer text-[10px] tabular-nums',
                  bg,
                  isSelected && 'ring-2 ring-sky-400 ring-offset-1 ring-offset-slate-950 scale-105',
                )}
              >
                <span className={cn('font-medium', done > 0 ? 'text-white' : 'text-slate-400')}>
                  {formatDateKey(key, 'd')}
                </span>
                <span className={cn('text-[9px]', done > 0 ? 'text-white/80' : 'text-slate-600')}>
                  {formatDateKey(key, 'MMM')}
                </span>
              </button>
            )
          })}
        </div>
      </GlassCard>

      {/* Habit Rows */}
      <GlassCard>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-white">Your Habits</h2>
            <p className="text-xs text-slate-400">
              Showing checklist for{' '}
              <span className="text-sky-300 font-medium">
                {selectedDate === todayKey ? 'Today' : formatDateKey(selectedDate, 'EEE, d MMM yyyy')}
              </span>
            </p>
          </div>
          {selectedDate !== todayKey && (
            <Button size="sm" variant="ghost" onClick={() => setSelectedDate(todayKey)}>
              Jump to Today
            </Button>
          )}
        </div>

        {habits.length === 0 ? (
          <EmptyState
            icon={CalendarCheck2}
            title="No habits created yet"
            description="Create a custom habit or click 'Load Starter Habits' to add Study, Gym, Reading, Drinking water, and Sleep routine."
            action={
              <Button size="sm" onClick={loadStarterHabits} loading={seeding}>
                <Sparkles className="h-3.5 w-3.5" />
                Load Starter Habits
              </Button>
            }
          />
        ) : (
          <div className="space-y-3">
            {computed.habitStats.map(
              ({ habit, completedSet, currentStreak, bestStreak, weeklyRate, completedSelectedDate }) => (
                <div
                  key={habit.id}
                  className="p-4 rounded-2xl bg-slate-900/45 border border-white/6 flex flex-col lg:flex-row lg:items-center gap-4"
                >
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => handleToggle(habit.id, selectedDate, completedSelectedDate)}
                      aria-label={`Toggle ${habit.name} on ${selectedDate}`}
                      className={cn(
                        'mt-0.5 h-6 w-6 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer transition-colors',
                        completedSelectedDate
                          ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                          : 'border-slate-500 hover:border-sky-400',
                      )}
                    >
                      {completedSelectedDate && <Check className="h-4 w-4 stroke-[3]" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: habit.color }}
                        />
                        <h3 className="text-sm font-medium text-white truncate">{habit.name}</h3>
                        <Badge tone="neutral" className="capitalize">
                          {habit.frequency}
                        </Badge>
                      </div>
                      {habit.description && (
                        <p className="text-xs text-slate-400 mt-1">{habit.description}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-4 mt-2 text-xs text-slate-400 tabular-nums">
                        <span className="inline-flex items-center gap-1 text-amber-300">
                          <Flame className="h-3.5 w-3.5" />
                          {currentStreak}d current
                        </span>
                        <span className="inline-flex items-center gap-1 text-violet-300">
                          <Trophy className="h-3.5 w-3.5" />
                          {bestStreak}d best
                        </span>
                        <span>{weeklyRate}% (7d)</span>
                      </div>
                    </div>
                  </div>

                  {/* Last 7 days quick toggle grid */}
                  <div className="flex items-center gap-1.5 justify-between lg:justify-end">
                    <div className="flex items-center gap-1">
                      {computed.last7.map((key) => {
                        const done = completedSet.has(key)
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => handleToggle(habit.id, key, done)}
                            title={`${habit.name} — ${formatDateKey(key, 'EEE, d MMM')}`}
                            className={cn(
                              'w-8 h-9 rounded-lg border flex flex-col items-center justify-center text-[10px] transition-all cursor-pointer',
                              done
                                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                                : 'bg-slate-950/50 border-white/8 text-slate-500 hover:border-slate-500',
                            )}
                          >
                            <span>{formatDateKey(key, 'EEEEE')}</span>
                            <span className="font-semibold tabular-nums">{formatDateKey(key, 'd')}</span>
                          </button>
                        )
                      })}
                    </div>
                    <div className="flex items-center gap-0.5 pl-2">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        aria-label={`Edit ${habit.name}`}
                        onClick={() => openEdit(habit)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 hover:text-rose-400"
                        aria-label={`Delete ${habit.name}`}
                        onClick={() => setDeleting(habit)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              ),
            )}
          </div>
        )}
      </GlassCard>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Habit' : 'Create Habit'}
        size="sm"
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Field label="Habit Name" htmlFor="hab-name" error={errors.name?.message}>
            <Input id="hab-name" placeholder="Evening Walk" {...register('name')} />
          </Field>
          <Field label="Description" htmlFor="hab-desc">
            <Textarea id="hab-desc" placeholder="Optional cue or target..." {...register('description')} />
          </Field>
          <Field label="Frequency" htmlFor="hab-freq">
            <Select id="hab-freq" {...register('frequency')}>
              <option value="daily">Daily</option>
              <option value="weekdays">Weekdays (Mon–Fri)</option>
              <option value="weekends">Weekends (Sat–Sun)</option>
              <option value="weekly">Weekly</option>
            </Select>
          </Field>
          <Field label="Color">
            <div className="flex flex-wrap gap-2">
              {SUBJECT_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setValue('color', color)}
                  aria-label={`Pick color ${color}`}
                  className={cn(
                    'h-7 w-7 rounded-full cursor-pointer transition-transform',
                    watch('color') === color &&
                      'ring-2 ring-white ring-offset-2 ring-offset-slate-900 scale-110',
                  )}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {editing ? 'Save Changes' : 'Create Habit'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete habit?"
        description={`Deleting "${deleting?.name}" will also remove all of its completion history.`}
        loading={deleteLoading}
        onCancel={() => setDeleting(null)}
        onConfirm={handleDelete}
      />
    </div>
  )
}
