import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  BookOpen,
  CalendarCheck2,
  Check,
  CheckSquare,
  Dumbbell,
  Plus,
  Timer,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useAuth } from '../contexts/AuthContext'
import {
  formatDateKey,
  formatDisplayDate,
  formatMinutes,
  getGreeting,
  getLastNDaysKeys,
  getTodayKey,
  isOverdueDate,
} from '../lib/date'
import { fetchDashboardBundle, toggleHabitLog, toggleTaskComplete } from '../lib/queries'
import { CHART_AXIS_TICK, CHART_GRID_COLOR, CHART_TOOLTIP_STYLE } from '../lib/charts'
import { GlassCard } from '../components/ui/GlassCard'
import { Button } from '../components/ui/Button'
import { Badge, EmptyState, ErrorBanner, LoadingState, StatCard } from '../components/ui/Feedback'
import { useToast } from '../components/ui/Toast'
import { cn } from '../lib/cn'
import type { Habit, HabitLog, StudySession, Task, Workout } from '../types/database'

export function DashboardPage() {
  const { user, profile, timezone } = useAuth()
  const toast = useToast()
  const todayKey = getTodayKey(timezone)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [sessions, setSessions] = useState<StudySession[]>([])
  const [habits, setHabits] = useState<Habit[]>([])
  const [habitLogs, setHabitLogs] = useState<HabitLog[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [workouts, setWorkouts] = useState<Workout[]>([])

  const loadData = useCallback(async () => {
    if (!user) return
    setLoading(true)
    setError(null)
    try {
      const data = await fetchDashboardBundle(user.id, todayKey)
      setSessions(data.sessions)
      setHabits(data.habits)
      setHabitLogs(data.habitLogs)
      setTasks(data.tasks)
      setWorkouts(data.workouts)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard data.')
    } finally {
      setLoading(false)
    }
  }, [user, todayKey])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const studyTargetMins = profile?.daily_study_target_minutes ?? 240

  const metrics = useMemo(() => {
    const todayStudyMinutes = sessions
      .filter((s) => s.session_date === todayKey)
      .reduce((sum, s) => sum + s.duration_minutes, 0)

    const todayWorkout = workouts.find((w) => w.workout_date === todayKey) ?? null
    const completedTodayHabitIds = new Set(
      habitLogs.filter((l) => l.log_date === todayKey && l.completed).map((l) => l.habit_id),
    )

    const habitRate =
      habits.length > 0 ? Math.round((completedTodayHabitIds.size / habits.length) * 100) : 0

    const pendingTasks = tasks.filter((t) => t.status === 'pending')
    const overdueCount = pendingTasks.filter((t) => isOverdueDate(t.due_date, todayKey)).length
    const todayTasks = tasks.filter((t) => t.due_date === todayKey)
    const todayTasksDone = todayTasks.filter((t) => t.status === 'completed').length

    // Weighted daily score based on actual data
    const studyRatio = Math.min(1, todayStudyMinutes / Math.max(1, studyTargetMins))
    const habitRatio = habits.length > 0 ? completedTodayHabitIds.size / habits.length : 0
    const taskRatio = todayTasks.length > 0 ? todayTasksDone / todayTasks.length : 0
    const workoutScore = todayWorkout ? 1 : 0

    const activePillars = [
      studyRatio,
      ...(habits.length > 0 ? [habitRatio] : []),
      ...(todayTasks.length > 0 ? [taskRatio] : []),
      workoutScore,
    ]
    const dailyProgress = Math.round(
      (activePillars.reduce((a, b) => a + b, 0) / activePillars.length) * 100,
    )

    // Weekly productivity series (study hours + habits completed + workouts)
    const last7 = getLastNDaysKeys(7, todayKey)
    const weeklyChart = last7.map((key) => {
      const mins = sessions
        .filter((s) => s.session_date === key)
        .reduce((sum, s) => sum + s.duration_minutes, 0)
      const hDone = habitLogs.filter((l) => l.log_date === key && l.completed).length
      const wDone = workouts.filter((w) => w.workout_date === key).length
      return {
        day: formatDateKey(key, 'EEE'),
        studyHours: Number((mins / 60).toFixed(2)),
        habits: hDone,
        workouts: wDone,
      }
    })

    const hasWeeklyActivity = weeklyChart.some(
      (d) => d.studyHours > 0 || d.habits > 0 || d.workouts > 0,
    )

    return {
      todayStudyMinutes,
      todayWorkout,
      completedTodayHabitIds,
      habitRate,
      pendingTasks,
      overdueCount,
      todayTasks,
      dailyProgress,
      weeklyChart,
      hasWeeklyActivity,
    }
  }, [sessions, habits, habitLogs, tasks, workouts, todayKey, studyTargetMins])

  const handleToggleTask = async (task: Task) => {
    try {
      await toggleTaskComplete(task, todayKey)
      toast.success(task.status === 'completed' ? 'Task reopened' : 'Task completed')
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update task')
    }
  }

  const handleToggleHabit = async (habit: Habit) => {
    if (!user) return
    const done = metrics.completedTodayHabitIds.has(habit.id)
    try {
      await toggleHabitLog(user.id, habit.id, todayKey, done)
      toast.success(done ? `Unchecked ${habit.name}` : `Completed ${habit.name}`)
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update habit')
    }
  }

  const firstName =
    profile?.full_name?.split(/\s+/)[0] || user?.email?.split('@')[0] || 'there'

  if (loading) return <LoadingState label="Syncing your dashboard..." />

  const ringRadius = 46
  const ringCircumference = 2 * Math.PI * ringRadius
  const ringOffset = ringCircumference * (1 - metrics.dailyProgress / 100)

  const priorityBadge: Record<Task['priority'], 'rose' | 'amber' | 'blue'> = {
    high: 'rose',
    medium: 'amber',
    low: 'blue',
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-sky-400 tracking-wide">
            {formatDisplayDate(timezone)}
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white mt-1">
            {getGreeting(timezone)}, {firstName}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/study">
            <Button variant="secondary" size="sm">
              <Timer className="h-3.5 w-3.5 text-sky-400" />
              Study Timer
            </Button>
          </Link>
          <Link to="/fitness">
            <Button variant="secondary" size="sm">
              <Dumbbell className="h-3.5 w-3.5 text-violet-400" />
              Log Workout
            </Button>
          </Link>
          <Link to="/planner">
            <Button size="sm">
              <Plus className="h-3.5 w-3.5" />
              New Task
            </Button>
          </Link>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Study Today"
          value={formatMinutes(metrics.todayStudyMinutes)}
          sublabel={`Target ${formatMinutes(studyTargetMins)}`}
          icon={BookOpen}
          accent="sky"
        />
        <StatCard
          label="Workout Status"
          value={metrics.todayWorkout ? 'Completed' : 'Pending'}
          sublabel={
            metrics.todayWorkout
              ? `${metrics.todayWorkout.name} • ${metrics.todayWorkout.duration_minutes}m`
              : `${workouts.length} logged past 7 days`
          }
          icon={Dumbbell}
          accent={metrics.todayWorkout ? 'emerald' : 'purple'}
        />
        <StatCard
          label="Habits Today"
          value={habits.length > 0 ? `${metrics.habitRate}%` : '—'}
          sublabel={
            habits.length > 0
              ? `${metrics.completedTodayHabitIds.size} of ${habits.length} done`
              : 'No habits created yet'
          }
          icon={CalendarCheck2}
          accent="purple"
        />
        <StatCard
          label="Pending Tasks"
          value={metrics.pendingTasks.length}
          sublabel={
            metrics.overdueCount > 0 ? `${metrics.overdueCount} overdue` : 'All caught up'
          }
          icon={CheckSquare}
          accent={metrics.overdueCount > 0 ? 'amber' : 'blue'}
        />
      </div>

      {/* Progress Ring + Weekly Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <GlassCard className="flex flex-col items-center justify-between gap-4">
          <div className="w-full flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Daily Progress</h2>
              <p className="text-xs text-slate-400">Weighted across today&apos;s pillars</p>
            </div>
            <Badge tone={metrics.dailyProgress >= 75 ? 'emerald' : 'blue'}>
              {metrics.dailyProgress >= 75 ? 'On Track' : 'In Progress'}
            </Badge>
          </div>

          <div className="relative h-32 w-32 flex items-center justify-center my-2">
            <svg className="h-32 w-32 -rotate-90" viewBox="0 0 112 112">
              <circle
                cx="56"
                cy="56"
                r={ringRadius}
                stroke="rgba(148,163,184,0.14)"
                strokeWidth="9"
                fill="none"
              />
              <circle
                cx="56"
                cy="56"
                r={ringRadius}
                stroke="url(#ring-gradient)"
                strokeWidth="9"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-all duration-700 ease-out"
              />
              <defs>
                <linearGradient id="ring-gradient" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#38bdf8" />
                  <stop offset="100%" stopColor="#8b5cf6" />
                </linearGradient>
              </defs>
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-semibold text-white tabular-nums">
                {metrics.dailyProgress}%
              </span>
              <span className="text-[11px] text-slate-400">complete</span>
            </div>
          </div>

          <div className="w-full grid grid-cols-3 gap-2 pt-2 border-t border-white/8 text-center">
            <div>
              <p className="text-xs font-semibold text-white tabular-nums">
                {Math.min(100, Math.round((metrics.todayStudyMinutes / Math.max(1, studyTargetMins)) * 100))}%
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">Study</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-white tabular-nums">{metrics.habitRate}%</p>
              <p className="text-[10px] text-slate-500 mt-0.5">Habits</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-white tabular-nums">
                {metrics.todayWorkout ? '100%' : '0%'}
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">Workout</p>
            </div>
          </div>
        </GlassCard>

        <GlassCard className="xl:col-span-2 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-white">Weekly Productivity</h2>
              <p className="text-xs text-slate-400">Study hours & habits completed (last 7 days)</p>
            </div>
            <Link
              to="/insights"
              className="text-xs text-sky-400 hover:text-sky-300 inline-flex items-center gap-1"
            >
              Deep insights
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {!metrics.hasWeeklyActivity ? (
            <EmptyState
              icon={BookOpen}
              title="No activity recorded this week"
              description="Log a study session, complete a habit, or finish a workout to populate your live weekly chart."
              className="flex-1 py-8"
            />
          ) : (
            <div className="h-56 w-full mt-auto">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={metrics.weeklyChart} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="dashStudy" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="dashHabits" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke={CHART_GRID_COLOR} vertical={false} />
                  <XAxis dataKey="day" tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                  <YAxis tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Area
                    type="monotone"
                    dataKey="studyHours"
                    name="Study (hrs)"
                    stroke="#38bdf8"
                    strokeWidth={2}
                    fill="url(#dashStudy)"
                  />
                  <Area
                    type="monotone"
                    dataKey="habits"
                    name="Habits Done"
                    stroke="#8b5cf6"
                    strokeWidth={2}
                    fill="url(#dashHabits)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </GlassCard>
      </div>

      {/* Today's Tasks + Habit Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <GlassCard>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-white">Today&apos;s Tasks</h2>
              <p className="text-xs text-slate-400">Due today or overdue pending items</p>
            </div>
            <Link
              to="/planner"
              className="text-xs text-sky-400 hover:text-sky-300 inline-flex items-center gap-1"
            >
              View all
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {(() => {
            const relevant = tasks
              .filter(
                (t) =>
                  t.due_date === todayKey ||
                  (t.status === 'pending' && isOverdueDate(t.due_date, todayKey)),
              )
              .slice(0, 6)

            if (relevant.length === 0) {
              return (
                <EmptyState
                  icon={CheckSquare}
                  title="Nothing due today"
                  description="Add tasks in your Daily Planner to stay organized and track priorities."
                  action={
                    <Link to="/planner">
                      <Button size="sm" variant="secondary">
                        <Plus className="h-3.5 w-3.5" />
                        Add task
                      </Button>
                    </Link>
                  }
                />
              )
            }

            return (
              <ul className="space-y-2">
                {relevant.map((task) => {
                  const overdue = task.status === 'pending' && isOverdueDate(task.due_date, todayKey)
                  return (
                    <li
                      key={task.id}
                      className="flex items-center gap-3 p-3 rounded-xl bg-slate-900/40 border border-white/6 hover:border-blue-400/20 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleTask(task)}
                        aria-label={`Mark ${task.title} complete`}
                        className={cn(
                          'h-5 w-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer',
                          task.status === 'completed'
                            ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                            : 'border-slate-500 hover:border-sky-400',
                        )}
                      >
                        {task.status === 'completed' && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            'text-sm truncate',
                            task.status === 'completed'
                              ? 'line-through text-slate-500'
                              : 'text-slate-100',
                          )}
                        >
                          {task.title}
                        </p>
                        {overdue && task.due_date && (
                          <p className="text-[11px] text-rose-400">
                            Overdue • {formatDateKey(task.due_date, 'd MMM')}
                          </p>
                        )}
                      </div>
                      <Badge tone={priorityBadge[task.priority]} className="capitalize">
                        {task.priority}
                      </Badge>
                    </li>
                  )
                })}
              </ul>
            )
          })()}
        </GlassCard>

        <GlassCard>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-white">Habit Checklist</h2>
              <p className="text-xs text-slate-400">Check off today&apos;s routines</p>
            </div>
            <Link
              to="/habits"
              className="text-xs text-sky-400 hover:text-sky-300 inline-flex items-center gap-1"
            >
              Manage
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {habits.length === 0 ? (
            <EmptyState
              icon={CalendarCheck2}
              title="No habits tracked yet"
              description="Create custom habits or load the starter set (Study, Gym, Reading, Water, Sleep)."
              action={
                <Link to="/habits">
                  <Button size="sm" variant="secondary">
                    <Plus className="h-3.5 w-3.5" />
                    Go to Habits
                  </Button>
                </Link>
              }
            />
          ) : (
            <ul className="space-y-2">
              {habits.slice(0, 6).map((habit) => {
                const done = metrics.completedTodayHabitIds.has(habit.id)
                return (
                  <li key={habit.id}>
                    <button
                      type="button"
                      onClick={() => handleToggleHabit(habit)}
                      className={cn(
                        'w-full flex items-center gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer',
                        done
                          ? 'bg-emerald-500/10 border-emerald-400/25'
                          : 'bg-slate-900/40 border-white/6 hover:border-blue-400/25',
                      )}
                    >
                      <span
                        className={cn(
                          'h-5 w-5 rounded-md border flex items-center justify-center shrink-0 transition-colors',
                          done
                            ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                            : 'border-slate-500',
                        )}
                      >
                        {done && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                      </span>
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: habit.color }}
                      />
                      <span
                        className={cn(
                          'text-sm flex-1 truncate',
                          done ? 'text-emerald-200 line-through' : 'text-slate-100',
                        )}
                      >
                        {habit.name}
                      </span>
                      <Badge tone="neutral" className="capitalize">
                        {habit.frequency}
                      </Badge>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </GlassCard>
      </div>
    </div>
  )
}
