import { useCallback, useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  BookOpen,
  Calendar,
  Clock,
  Play,
  Plus,
  Square,
  Target,
  Trash2,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useAuth } from '../contexts/AuthContext'
import { requireSupabase } from '../lib/supabase'
import {
  formatDateKey,
  formatElapsed,
  formatMinutes,
  getLastNDaysKeys,
  getTodayKey,
  isoToDateKey,
} from '../lib/date'
import { fetchStudyData } from '../lib/queries'
import {
  CHART_AXIS_TICK,
  CHART_GRID_COLOR,
  CHART_TOOLTIP_STYLE,
  SUBJECT_COLORS,
} from '../lib/charts'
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
import type { StudySession, Subject } from '../types/database'

const TIMER_STORAGE_KEY = 'lifeos_active_study_timer'

interface StoredTimer {
  sessionId: string
  subjectId: string | null
  startedAt: string
  notes: string
}

const subjectSchema = z.object({
  name: z.string().trim().min(1, 'Subject name is required').max(80),
  color: z.string().min(4),
  target_hours_weekly: z.number().min(0).max(120),
})

const manualSessionSchema = z.object({
  subject_id: z.string().optional(),
  session_date: z.string().min(10, 'Select a valid date'),
  duration_minutes: z.number().int().min(1, 'At least 1 minute').max(1440, 'Max 24 hours'),
  notes: z.string().max(600).optional(),
})

type SubjectFormValues = z.infer<typeof subjectSchema>
type ManualSessionValues = z.infer<typeof manualSessionSchema>

export function StudyPage() {
  const { user, profile, timezone, refreshProfile } = useAuth()
  const toast = useToast()
  const todayKey = getTodayKey(timezone)

  const [subjects, setSubjects] = useState<Subject[]>([])
  const [sessions, setSessions] = useState<StudySession[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Persistent timer state
  const [activeSession, setActiveSession] = useState<StoredTimer | null>(null)
  const [timerSubjectId, setTimerSubjectId] = useState<string>('')
  const [timerNotes, setTimerNotes] = useState('')
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [timerBusy, setTimerBusy] = useState(false)

  // Modals
  const [subjectModal, setSubjectModal] = useState(false)
  const [manualModal, setManualModal] = useState(false)
  const [targetModal, setTargetModal] = useState(false)
  const [targetDraft, setTargetDraft] = useState('240')
  const [confirmDelete, setConfirmDelete] = useState<{
    type: 'subject' | 'session'
    id: string
    label: string
  } | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  const subjectForm = useForm<SubjectFormValues>({
    resolver: zodResolver(subjectSchema),
    defaultValues: { name: '', color: SUBJECT_COLORS[0], target_hours_weekly: 5 },
  })

  const manualForm = useForm<ManualSessionValues>({
    resolver: zodResolver(manualSessionSchema),
    defaultValues: { subject_id: '', session_date: todayKey, duration_minutes: 45, notes: '' },
  })

  const syncStoredTimer = (timer: StoredTimer | null) => {
    setActiveSession(timer)
    if (timer) {
      localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(timer))
      setTimerSubjectId(timer.subjectId ?? '')
      setTimerNotes(timer.notes)
    } else {
      localStorage.removeItem(TIMER_STORAGE_KEY)
      setElapsedSeconds(0)
    }
  }

  const loadData = useCallback(async () => {
    if (!user) return
    setLoading(true)
    setError(null)
    try {
      const data = await fetchStudyData(user.id)
      setSubjects(data.subjects)
      setSessions(data.sessions.filter((s) => !s.is_active))

      // Restore active timer from Supabase first (authoritative), fallback to localStorage match
      const dbActive = data.sessions.find((s) => s.is_active && s.started_at)
      if (dbActive && dbActive.started_at) {
        syncStoredTimer({
          sessionId: dbActive.id,
          subjectId: dbActive.subject_id,
          startedAt: dbActive.started_at,
          notes: dbActive.notes ?? '',
        })
      } else {
        const raw = localStorage.getItem(TIMER_STORAGE_KEY)
        if (raw) {
          localStorage.removeItem(TIMER_STORAGE_KEY)
        }
        setActiveSession(null)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load study data.')
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    void loadData()
  }, [loadData])

  // Compute elapsed strictly from persisted ISO timestamp so refreshes never lose accuracy
  useEffect(() => {
    if (!activeSession) {
      setElapsedSeconds(0)
      return
    }
    const updateTick = () => {
      const diffMs = Date.now() - Date.parse(activeSession.startedAt)
      setElapsedSeconds(Math.max(0, Math.floor(diffMs / 1000)))
    }
    updateTick()
    const interval = window.setInterval(updateTick, 1000)
    return () => window.clearInterval(interval)
  }, [activeSession])

  const startTimer = async () => {
    if (!user) return
    setTimerBusy(true)
    try {
      const db = requireSupabase()
      const startedAt = new Date().toISOString()
      const sessionDate = isoToDateKey(startedAt, timezone)
      const { data, error: err } = await db
        .from('study_sessions')
        .insert({
          user_id: user.id,
          subject_id: timerSubjectId || null,
          session_date: sessionDate,
          started_at: startedAt,
          duration_minutes: 0,
          notes: timerNotes.trim() || null,
          is_active: true,
        })
        .select()
        .single()

      if (err) throw new Error(err.message)
      syncStoredTimer({
        sessionId: data.id,
        subjectId: data.subject_id,
        startedAt,
        notes: timerNotes.trim(),
      })
      toast.success('Study timer started — synced across refreshes')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not start timer')
    } finally {
      setTimerBusy(false)
    }
  }

  const stopTimer = async () => {
    if (!user || !activeSession) return
    setTimerBusy(true)
    try {
      const db = requireSupabase()
      const endedAt = new Date().toISOString()
      const durationMinutes = Math.max(
        1,
        Math.round((Date.parse(endedAt) - Date.parse(activeSession.startedAt)) / 60000),
      )
      const { error: err } = await db
        .from('study_sessions')
        .update({
          ended_at: endedAt,
          duration_minutes: durationMinutes,
          notes: timerNotes.trim() || null,
          subject_id: timerSubjectId || null,
          is_active: false,
        })
        .eq('id', activeSession.sessionId)
        .eq('user_id', user.id)

      if (err) throw new Error(err.message)
      syncStoredTimer(null)
      setTimerNotes('')
      toast.success(`Saved ${formatMinutes(durationMinutes)} study session`)
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not stop timer')
    } finally {
      setTimerBusy(false)
    }
  }

  const onCreateSubject = async (values: SubjectFormValues) => {
    if (!user) return
    try {
      const db = requireSupabase()
      const { error: err } = await db.from('subjects').insert({
        user_id: user.id,
        name: values.name,
        color: values.color,
        target_hours_weekly: values.target_hours_weekly,
      })
      if (err) throw new Error(err.message)
      toast.success(`Added subject "${values.name}"`)
      setSubjectModal(false)
      subjectForm.reset({ name: '', color: SUBJECT_COLORS[0], target_hours_weekly: 5 })
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create subject')
    }
  }

  const onCreateManual = async (values: ManualSessionValues) => {
    if (!user) return
    try {
      const db = requireSupabase()
      const { error: err } = await db.from('study_sessions').insert({
        user_id: user.id,
        subject_id: values.subject_id || null,
        session_date: values.session_date,
        duration_minutes: values.duration_minutes,
        notes: values.notes?.trim() || null,
        is_active: false,
      })
      if (err) throw new Error(err.message)
      toast.success(`Logged ${formatMinutes(values.duration_minutes)} study session`)
      setManualModal(false)
      manualForm.reset({ subject_id: '', session_date: todayKey, duration_minutes: 45, notes: '' })
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to log session')
    }
  }

  const saveDailyTarget = async () => {
    if (!user) return
    const mins = Number(targetDraft)
    if (Number.isNaN(mins) || mins < 15 || mins > 960) {
      toast.error('Daily target must be between 15 and 960 minutes')
      return
    }
    try {
      const db = requireSupabase()
      const { error: err } = await db
        .from('profiles')
        .update({ daily_study_target_minutes: Math.round(mins) })
        .eq('id', user.id)
      if (err) throw new Error(err.message)
      await refreshProfile()
      setTargetModal(false)
      toast.success('Daily study target updated')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update target')
    }
  }

  const handleConfirmDelete = async () => {
    if (!user || !confirmDelete) return
    setDeleteLoading(true)
    try {
      const db = requireSupabase()
      const table = confirmDelete.type === 'subject' ? 'subjects' : 'study_sessions'
      const { error: err } = await db
        .from(table)
        .delete()
        .eq('id', confirmDelete.id)
        .eq('user_id', user.id)
      if (err) throw new Error(err.message)
      toast.success(`${confirmDelete.type === 'subject' ? 'Subject' : 'Session'} deleted`)
      setConfirmDelete(null)
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed')
    } finally {
      setDeleteLoading(false)
    }
  }

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects])
  const dailyTarget = profile?.daily_study_target_minutes ?? 240

  const analytics = useMemo(() => {
    const last7 = getLastNDaysKeys(7, todayKey)
    const last30 = getLastNDaysKeys(30, todayKey)
    const weekSet = new Set(last7)
    const monthSet = new Set(last30)

    const todayMinutes = sessions
      .filter((s) => s.session_date === todayKey)
      .reduce((sum, s) => sum + s.duration_minutes, 0)
    const weekMinutes = sessions
      .filter((s) => weekSet.has(s.session_date))
      .reduce((sum, s) => sum + s.duration_minutes, 0)
    const monthMinutes = sessions
      .filter((s) => monthSet.has(s.session_date))
      .reduce((sum, s) => sum + s.duration_minutes, 0)

    const weeklyChart = last7.map((key) => {
      const mins = sessions
        .filter((s) => s.session_date === key)
        .reduce((sum, s) => sum + s.duration_minutes, 0)
      return {
        day: formatDateKey(key, 'EEE'),
        hours: Number((mins / 60).toFixed(2)),
      }
    })

    const bySubjectMap = new Map<string, number>()
    for (const s of sessions) {
      const key = s.subject_id ?? 'unassigned'
      bySubjectMap.set(key, (bySubjectMap.get(key) ?? 0) + s.duration_minutes)
    }
    const subjectBreakdown = Array.from(bySubjectMap.entries())
      .map(([id, minutes]) => {
        const subj = subjectMap.get(id)
        return {
          name: subj?.name ?? 'General',
          color: subj?.color ?? '#64748b',
          minutes,
          hours: Number((minutes / 60).toFixed(2)),
        }
      })
      .sort((a, b) => b.minutes - a.minutes)

    const targetPct = Math.min(100, Math.round((todayMinutes / Math.max(1, dailyTarget)) * 100))

    return {
      todayMinutes,
      weekMinutes,
      monthMinutes,
      weeklyChart,
      subjectBreakdown,
      targetPct,
    }
  }, [sessions, todayKey, subjectMap, dailyTarget])

  if (loading) return <LoadingState label="Loading Study Hub..." />

  return (
    <div className="space-y-6">
      <PageHeader
        title="Study Hub"
        subtitle="Track deep work sessions with a refresh-safe live timer and subject analytics."
        action={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setTargetDraft(String(dailyTarget))
                setTargetModal(true)
              }}
            >
              <Target className="h-3.5 w-3.5" />
              Daily Target ({formatMinutes(dailyTarget)})
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setSubjectModal(true)}>
              <Plus className="h-3.5 w-3.5" />
              Add Subject
            </Button>
            <Button size="sm" onClick={() => setManualModal(true)}>
              <Clock className="h-3.5 w-3.5" />
              Log Session
            </Button>
          </>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Today"
          value={formatMinutes(analytics.todayMinutes)}
          sublabel={`${analytics.targetPct}% of ${formatMinutes(dailyTarget)} target`}
          icon={Clock}
          accent="sky"
        />
        <StatCard
          label="Last 7 Days"
          value={formatMinutes(analytics.weekMinutes)}
          sublabel={`${(analytics.weekMinutes / 60).toFixed(1)} hrs total`}
          icon={Calendar}
          accent="blue"
        />
        <StatCard
          label="Last 30 Days"
          value={formatMinutes(analytics.monthMinutes)}
          sublabel={`${(analytics.monthMinutes / 60).toFixed(1)} hrs total`}
          icon={BookOpen}
          accent="purple"
        />
        <StatCard
          label="Subjects"
          value={subjects.length}
          sublabel={`${sessions.length} completed sessions`}
          icon={Target}
          accent="emerald"
        />
      </div>

      {/* Live Timer + Subjects */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <GlassCard className="xl:col-span-2 flex flex-col justify-between gap-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Focus Timer</h2>
              <p className="text-xs text-slate-400">
                Start timestamp persists in Supabase — refreshes never reset elapsed time.
              </p>
            </div>
            <Badge tone={activeSession ? 'emerald' : 'neutral'}>
              {activeSession ? 'Running' : 'Idle'}
            </Badge>
          </div>

          <div className="flex flex-col items-center justify-center py-6 rounded-2xl bg-slate-950/45 border border-white/6 relative overflow-hidden">
            {activeSession && (
              <div className="absolute inset-0 bg-gradient-to-r from-blue-500/8 via-violet-500/8 to-sky-500/8 animate-pulse-soft pointer-events-none" />
            )}
            <span className="relative text-5xl sm:text-6xl font-semibold tracking-tight text-white tabular-nums">
              {formatElapsed(elapsedSeconds)}
            </span>
            {activeSession && (
              <p className="relative text-xs text-sky-300 mt-2">
                Started at{' '}
                {new Intl.DateTimeFormat('en-IN', {
                  timeZone: timezone,
                  hour: '2-digit',
                  minute: '2-digit',
                }).format(new Date(activeSession.startedAt))}
              </p>
            )}
            <div className="relative w-full max-w-xs mt-5 h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-400 to-violet-500 transition-all duration-500"
                style={{ width: `${analytics.targetPct}%` }}
              />
            </div>
            <p className="relative text-[11px] text-slate-400 mt-1.5">
              Daily goal progress: {analytics.targetPct}%
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              value={timerSubjectId}
              onChange={(e) => setTimerSubjectId(e.target.value)}
              aria-label="Select study subject"
            >
              <option value="">General study (no subject)</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
            <Input
              value={timerNotes}
              onChange={(e) => setTimerNotes(e.target.value)}
              placeholder="Session notes (optional)..."
            />
          </div>

          <div className="flex flex-wrap gap-2.5">
            {activeSession ? (
              <Button variant="danger" onClick={stopTimer} loading={timerBusy} className="min-w-[160px]">
                <Square className="h-4 w-4 fill-current" />
                Stop & Save Session
              </Button>
            ) : (
              <Button onClick={startTimer} loading={timerBusy} className="min-w-[160px]">
                <Play className="h-4 w-4 fill-current" />
                Start Timer
              </Button>
            )}
          </div>
        </GlassCard>

        <GlassCard className="flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-white">Subjects</h2>
            <Button size="sm" variant="ghost" onClick={() => setSubjectModal(true)}>
              <Plus className="h-3.5 w-3.5" />
              New
            </Button>
          </div>
          {subjects.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No subjects yet"
              description="Organize your study time by creating subjects with weekly hour targets."
              className="flex-1"
            />
          ) : (
            <ul className="space-y-2 overflow-y-auto max-h-72 pr-1">
              {subjects.map((subj) => {
                const totalMins = sessions
                  .filter((s) => s.subject_id === subj.id)
                  .reduce((sum, s) => sum + s.duration_minutes, 0)
                return (
                  <li
                    key={subj.id}
                    className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-900/40 border border-white/6"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="h-3 w-3 rounded-full shrink-0"
                        style={{ backgroundColor: subj.color }}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-100 truncate">{subj.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {formatMinutes(totalMins)} logged • {subj.target_hours_weekly}h/wk goal
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() =>
                        setConfirmDelete({ type: 'subject', id: subj.id, label: subj.name })
                      }
                      aria-label={`Delete ${subj.name}`}
                      className="h-8 w-8 hover:text-rose-400 hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
        </GlassCard>
      </div>

      {/* Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <GlassCard>
          <h2 className="text-sm font-semibold text-white">Weekly Study Hours</h2>
          <p className="text-xs text-slate-400 mb-4">Daily total across the past 7 days</p>
          {analytics.weekMinutes === 0 ? (
            <EmptyState
              icon={Clock}
              title="No sessions this week"
              description="Use the focus timer or log a manual session to see your weekly bar chart."
            />
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.weeklyChart} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke={CHART_GRID_COLOR} vertical={false} />
                  <XAxis dataKey="day" tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                  <YAxis tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Bar dataKey="hours" name="Hours" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </GlassCard>

        <GlassCard>
          <h2 className="text-sm font-semibold text-white">Subject Breakdown</h2>
          <p className="text-xs text-slate-400 mb-4">Cumulative hours per subject</p>
          {analytics.subjectBreakdown.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No subject distribution yet"
              description="Once you log study sessions, your breakdown by subject appears here."
            />
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="h-56 w-full sm:w-56 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={analytics.subjectBreakdown}
                      dataKey="hours"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={3}
                    >
                      {analytics.subjectBreakdown.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} stroke="rgba(5,8,20,0.8)" />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="space-y-2 flex-1 w-full">
                {analytics.subjectBreakdown.map((item) => (
                  <li key={item.name} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-slate-300 truncate">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate">{item.name}</span>
                    </span>
                    <span className="font-medium text-white tabular-nums">
                      {formatMinutes(item.minutes)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </GlassCard>
      </div>

      {/* History */}
      <GlassCard>
        <h2 className="text-sm font-semibold text-white mb-4">Study History</h2>
        {sessions.length === 0 ? (
          <EmptyState
            icon={Clock}
            title="No completed sessions yet"
            description="Your timer and manual entries will be listed here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/8 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Subject</th>
                  <th className="py-2.5 px-3">Duration</th>
                  <th className="py-2.5 px-3">Notes</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {sessions.slice(0, 25).map((s) => {
                  const subj = s.subject_id ? subjectMap.get(s.subject_id) : null
                  return (
                    <tr key={s.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-3 text-slate-300 whitespace-nowrap tabular-nums">
                        {formatDateKey(s.session_date, 'd MMM yyyy')}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-2 text-slate-200">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: subj?.color ?? '#64748b' }}
                          />
                          {subj?.name ?? 'General'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-sky-300 font-medium tabular-nums whitespace-nowrap">
                        {formatMinutes(s.duration_minutes)}
                      </td>
                      <td className="py-3 px-3 text-slate-400 max-w-xs truncate">
                        {s.notes || '—'}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 hover:text-rose-400"
                          aria-label="Delete session"
                          onClick={() =>
                            setConfirmDelete({
                              type: 'session',
                              id: s.id,
                              label: `${formatMinutes(s.duration_minutes)} on ${s.session_date}`,
                            })
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>

      {/* Add Subject Modal */}
      <Modal open={subjectModal} onClose={() => setSubjectModal(false)} title="Add Subject" size="sm">
        <form onSubmit={subjectForm.handleSubmit(onCreateSubject)} className="space-y-4">
          <Field label="Subject Name" htmlFor="subj-name" error={subjectForm.formState.errors.name?.message}>
            <Input id="subj-name" placeholder="Data Structures" {...subjectForm.register('name')} />
          </Field>
          <Field
            label="Weekly Target (hours)"
            htmlFor="subj-target"
            error={subjectForm.formState.errors.target_hours_weekly?.message}
          >
            <Input
              id="subj-target"
              type="number"
              step="0.5"
              min="0"
              max="120"
              {...subjectForm.register('target_hours_weekly', { valueAsNumber: true })}
            />
          </Field>
          <Field label="Accent Color">
            <div className="flex flex-wrap gap-2">
              {SUBJECT_COLORS.map((color) => {
                const selected = subjectForm.watch('color') === color
                return (
                  <button
                    key={color}
                    type="button"
                    onClick={() => subjectForm.setValue('color', color)}
                    aria-label={`Pick color ${color}`}
                    className={`h-7 w-7 rounded-full cursor-pointer transition-transform ${
                      selected ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-900 scale-110' : ''
                    }`}
                    style={{ backgroundColor: color }}
                  />
                )
              })}
            </div>
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setSubjectModal(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={subjectForm.formState.isSubmitting}>
              Create Subject
            </Button>
          </div>
        </form>
      </Modal>

      {/* Manual Session Modal */}
      <Modal open={manualModal} onClose={() => setManualModal(false)} title="Log Manual Session" size="sm">
        <form onSubmit={manualForm.handleSubmit(onCreateManual)} className="space-y-4">
          <Field label="Subject" htmlFor="man-subj">
            <Select id="man-subj" {...manualForm.register('subject_id')}>
              <option value="">General study</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date" htmlFor="man-date" error={manualForm.formState.errors.session_date?.message}>
              <Input id="man-date" type="date" {...manualForm.register('session_date')} />
            </Field>
            <Field
              label="Duration (mins)"
              htmlFor="man-dur"
              error={manualForm.formState.errors.duration_minutes?.message}
            >
              <Input id="man-dur" type="number" min="1" max="1440" {...manualForm.register('duration_minutes', { valueAsNumber: true })} />
            </Field>
          </div>
          <Field label="Notes" htmlFor="man-notes">
            <Textarea id="man-notes" placeholder="Topics covered..." {...manualForm.register('notes')} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setManualModal(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={manualForm.formState.isSubmitting}>
              Save Session
            </Button>
          </div>
        </form>
      </Modal>

      {/* Daily Target Modal */}
      <Modal open={targetModal} onClose={() => setTargetModal(false)} title="Daily Study Target" size="sm">
        <div className="space-y-4">
          <Field label="Target Minutes Per Day" hint="Recommended: 120 to 360 minutes">
            <Input
              type="number"
              min="15"
              max="960"
              value={targetDraft}
              onChange={(e) => setTargetDraft(e.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setTargetModal(false)}>
              Cancel
            </Button>
            <Button onClick={saveDailyTarget}>Update Target</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={`Delete ${confirmDelete?.type}?`}
        description={`Are you sure you want to delete "${confirmDelete?.label}"?`}
        loading={deleteLoading}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}
