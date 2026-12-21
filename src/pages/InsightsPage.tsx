import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BarChart3,
  BookOpen,
  CalendarCheck2,
  CheckSquare,
  Dumbbell,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useAuth } from '../contexts/AuthContext'
import { formatDateKey, formatMinutes, getLastNDaysKeys, getTodayKey, shiftDateKey } from '../lib/date'
import { requireSupabase } from '../lib/supabase'
import { CHART_AXIS_TICK, CHART_GRID_COLOR, CHART_TOOLTIP_STYLE } from '../lib/charts'
import { GlassCard } from '../components/ui/GlassCard'
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatCard,
} from '../components/ui/Feedback'
import type { Habit, HabitLog, StudySession, Task, Workout } from '../types/database'

export function InsightsPage() {
  const { user, timezone } = useAuth()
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
      const db = requireSupabase()
      const [sRes, hRes, lRes, tRes, wRes] = await Promise.all([
        db.from('study_sessions').select('*').eq('user_id', user.id).eq('is_active', false),
        db.from('habits').select('*').eq('user_id', user.id),
        db.from('habit_logs').select('*').eq('user_id', user.id),
        db.from('tasks').select('*').eq('user_id', user.id),
        db.from('workouts').select('*').eq('user_id', user.id).eq('is_template', false),
      ])
      const firstErr = sRes.error || hRes.error || lRes.error || tRes.error || wRes.error
      if (firstErr) throw new Error(firstErr.message)

      setSessions((sRes.data ?? []) as StudySession[])
      setHabits((hRes.data ?? []) as Habit[])
      setHabitLogs((lRes.data ?? []) as HabitLog[])
      setTasks((tRes.data ?? []) as Task[])
      setWorkouts((wRes.data ?? []) as Workout[])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load analytics.')
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const analytics = useMemo(() => {
    const totalStudyMinutes = sessions.reduce((sum, s) => sum + s.duration_minutes, 0)
    const tasksCompleted = tasks.filter((t) => t.status === 'completed').length

    const last7 = getLastNDaysKeys(7, todayKey)
    const last30 = getLastNDaysKeys(30, todayKey)
    const weekSet = new Set(last7)
    const monthSet = new Set(last30)

    const weeklyStudyMins = sessions
      .filter((s) => weekSet.has(s.session_date))
      .reduce((sum, s) => sum + s.duration_minutes, 0)
    const monthlyStudyMins = sessions
      .filter((s) => monthSet.has(s.session_date))
      .reduce((sum, s) => sum + s.duration_minutes, 0)

    const completedLogsLast30 = habitLogs.filter((l) => l.completed && monthSet.has(l.log_date)).length
    const habitRate30 =
      habits.length > 0 ? Math.round((completedLogsLast30 / (habits.length * 30)) * 100) : 0

    // Weekly trend (last 7 days)
    const weeklySeries = last7.map((key) => {
      const mins = sessions
        .filter((s) => s.session_date === key)
        .reduce((sum, s) => sum + s.duration_minutes, 0)
      const hDone = habitLogs.filter((l) => l.completed && l.log_date === key).length
      const wDone = workouts.filter((w) => w.workout_date === key).length
      return {
        label: formatDateKey(key, 'EEE'),
        studyHours: Number((mins / 60).toFixed(2)),
        habits: hDone,
        workouts: wDone,
      }
    })

    // 30-day study & trend series
    const monthlySeries = last30.map((key) => {
      const mins = sessions
        .filter((s) => s.session_date === key)
        .reduce((sum, s) => sum + s.duration_minutes, 0)
      const hPct =
        habits.length > 0
          ? Math.round(
              (habitLogs.filter((l) => l.completed && l.log_date === key).length / habits.length) *
                100,
            )
          : 0
      return {
        date: formatDateKey(key, 'd MMM'),
        studyHours: Number((mins / 60).toFixed(2)),
        habitPct: hPct,
      }
    })

    // Workout frequency over 6 weeks
    const workoutFreq = [5, 4, 3, 2, 1, 0].map((weeksAgo) => {
      const keys = new Set(getLastNDaysKeys(7, shiftDateKey(todayKey, -(weeksAgo * 7))))
      const count = workouts.filter((w) => keys.has(w.workout_date)).length
      return {
        week: weeksAgo === 0 ? 'Current' : `${weeksAgo}w ago`,
        workouts: count,
      }
    })

    return {
      totalStudyMinutes,
      weeklyStudyMins,
      monthlyStudyMins,
      tasksCompleted,
      habitRate30,
      weeklySeries,
      monthlySeries,
      workoutFreq,
      hasStudy: sessions.length > 0,
      hasHabits: habitLogs.length > 0,
      hasWorkouts: workouts.length > 0,
    }
  }, [sessions, habits, habitLogs, tasks, workouts, todayKey])

  if (loading) return <LoadingState label="Computing live analytics..." />

  return (
    <div className="space-y-6">
      <PageHeader
        title="Insights & Analytics"
        subtitle="Cross-module trends calculated strictly from your real Supabase records."
      />

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Total Study Hours"
          value={`${(analytics.totalStudyMinutes / 60).toFixed(1)}h`}
          sublabel={`${formatMinutes(analytics.monthlyStudyMins)} past 30d`}
          icon={BookOpen}
          accent="sky"
        />
        <StatCard
          label="30-Day Habit Rate"
          value={habits.length > 0 ? `${analytics.habitRate30}%` : '—'}
          sublabel={`${habits.length} tracked habits`}
          icon={CalendarCheck2}
          accent="purple"
        />
        <StatCard
          label="Workouts Logged"
          value={workouts.length}
          sublabel="Total recorded sessions"
          icon={Dumbbell}
          accent="emerald"
        />
        <StatCard
          label="Tasks Completed"
          value={analytics.tasksCompleted}
          sublabel={`${tasks.length} total tasks created`}
          icon={CheckSquare}
          accent="blue"
        />
      </div>

      {/* 30-Day Study Area Chart */}
      <GlassCard>
        <h2 className="text-sm font-semibold text-white">Monthly Study Progress</h2>
        <p className="text-xs text-slate-400 mb-4">Daily study hours over the past 30 days</p>
        {!analytics.hasStudy ? (
          <EmptyState
            icon={BookOpen}
            title="No study data recorded"
            description="Complete a focus timer session or manual log in Study Hub to visualize your 30-day progress."
          />
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={analytics.monthlySeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="insStudy" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#38bdf8" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={CHART_GRID_COLOR} vertical={false} />
                <XAxis dataKey="date" tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} minTickGap={22} />
                <YAxis tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Area
                  type="monotone"
                  dataKey="studyHours"
                  name="Study (hrs)"
                  stroke="#38bdf8"
                  strokeWidth={2}
                  fill="url(#insStudy)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </GlassCard>

      {/* Weekly Combined + Workout Frequency */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <GlassCard>
          <h2 className="text-sm font-semibold text-white">Weekly Productivity Trend</h2>
          <p className="text-xs text-slate-400 mb-4">Study hours vs habits completed (last 7 days)</p>
          {!analytics.hasStudy && !analytics.hasHabits ? (
            <EmptyState
              icon={BarChart3}
              title="No weekly records yet"
              description="Log study time or habits to compare your daily momentum."
            />
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.weeklySeries} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke={CHART_GRID_COLOR} vertical={false} />
                  <XAxis dataKey="label" tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                  <YAxis tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: 11, color: '#94a3b8' }} />
                  <Bar dataKey="studyHours" name="Study (hrs)" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="habits" name="Habits Done" fill="#8b5cf6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </GlassCard>

        <GlassCard>
          <h2 className="text-sm font-semibold text-white">Workout Frequency (6 Weeks)</h2>
          <p className="text-xs text-slate-400 mb-4">Completed sessions per rolling week</p>
          {!analytics.hasWorkouts ? (
            <EmptyState
              icon={Dumbbell}
              title="No workouts recorded yet"
              description="Log workouts in the Fitness Hub to track your weekly consistency."
            />
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.workoutFreq} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid stroke={CHART_GRID_COLOR} vertical={false} />
                  <XAxis dataKey="week" tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Bar dataKey="workouts" name="Workouts" fill="#10b981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </GlassCard>
      </div>

      {/* 30-day Habit Completion Line */}
      <GlassCard>
        <h2 className="text-sm font-semibold text-white">Daily Habit Completion Rate (%)</h2>
        <p className="text-xs text-slate-400 mb-4">Missed days count as 0% — never assumed complete</p>
        {!analytics.hasHabits ? (
          <EmptyState
            icon={CalendarCheck2}
            title="No habit logs yet"
            description="Check off habits in the Habit Tracker to build your completion curve."
          />
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={analytics.monthlySeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid stroke={CHART_GRID_COLOR} vertical={false} />
                <XAxis dataKey="date" tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} minTickGap={22} />
                <YAxis domain={[0, 100]} tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Line
                  type="monotone"
                  dataKey="habitPct"
                  name="Completion %"
                  stroke="#a78bfa"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </GlassCard>
    </div>
  )
}
