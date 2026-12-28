import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { CheckCircle2, Database, LogOut, RotateCcw, Save, User } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { updateProfile } from '../lib/queries'
import { DEFAULT_TIMEZONE } from '../lib/date'
import { GlassCard } from '../components/ui/GlassCard'
import { Button } from '../components/ui/Button'
import { Field, Input, Select, Textarea } from '../components/ui/FormControls'
import { ConfirmDialog } from '../components/ui/Modal'
import { Badge, PageHeader } from '../components/ui/Feedback'
import { useToast } from '../components/ui/Toast'
import { SupabaseConfigNotice } from '../components/SupabaseConfigNotice'

const settingsSchema = z.object({
  full_name: z.string().trim().min(1, 'Name is required').max(80),
  timezone: z.string().min(1),
  daily_study_target_minutes: z.number().int().min(15).max(960),
  weekly_workout_target: z.number().int().min(1).max(14),
  bio: z.string().max(300).optional(),
})

type SettingsValues = z.infer<typeof settingsSchema>

const TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'Asia/Dubai',
  'Asia/Singapore',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Los_Angeles',
]

export function SettingsPage() {
  const { user, profile, configured, isGuest, refreshProfile, resetGuestData, signOut } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [confirmReset, setConfirmReset] = useState(false)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<SettingsValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      full_name: '',
      timezone: DEFAULT_TIMEZONE,
      daily_study_target_minutes: 240,
      weekly_workout_target: 4,
      bio: '',
    },
  })

  useEffect(() => {
    reset({
      full_name: profile?.full_name ?? user?.email?.split('@')[0] ?? '',
      timezone: profile?.timezone ?? DEFAULT_TIMEZONE,
      daily_study_target_minutes: profile?.daily_study_target_minutes ?? 240,
      weekly_workout_target: profile?.weekly_workout_target ?? 4,
      bio: profile?.bio ?? '',
    })
  }, [profile, user, reset])

  const onSubmit = async (values: SettingsValues) => {
    if (!user) return
    try {
      await updateProfile(user.id, {
        full_name: values.full_name,
        timezone: values.timezone,
        daily_study_target_minutes: values.daily_study_target_minutes,
        weekly_workout_target: values.weekly_workout_target,
        bio: values.bio?.trim() || null,
      })
      await refreshProfile()
      toast.success(isGuest ? 'Guest preferences saved locally' : 'Settings saved')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save settings')
    }
  }

  const handleLogout = async () => {
    await signOut()
    navigate('/login')
  }

  const handleResetGuest = () => {
    resetGuestData()
    setConfirmReset(false)
    toast.success('All local guest data cleared')
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader
        title="Settings"
        subtitle="Manage your profile, timezone, daily targets, and account security."
      />

      {!configured && !isGuest && <SupabaseConfigNotice />}

      <GlassCard className="space-y-5">
        <div className="flex items-center gap-3 pb-4 border-b border-white/8">
          <div className="h-10 w-10 rounded-xl bg-blue-500/15 border border-blue-400/25 flex items-center justify-center">
            <User className="h-5 w-5 text-sky-400" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white">Profile & Goals</h2>
            <p className="text-xs text-slate-400">
              {isGuest ? 'Guest Mode • Saved locally in this browser' : user?.email}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Display Name" htmlFor="set-name" error={errors.full_name?.message}>
              <Input id="set-name" {...register('full_name')} />
            </Field>
            <Field label="Timezone" htmlFor="set-tz" hint="Controls daily date boundaries">
              <Select id="set-tz" {...register('timezone')}>
                {TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field
              label="Daily Study Target (mins)"
              htmlFor="set-study"
              error={errors.daily_study_target_minutes?.message}
            >
              <Input
                id="set-study"
                type="number"
                min="15"
                max="960"
                {...register('daily_study_target_minutes', { valueAsNumber: true })}
              />
            </Field>
            <Field
              label="Weekly Workout Target"
              htmlFor="set-workout"
              error={errors.weekly_workout_target?.message}
            >
              <Input
                id="set-workout"
                type="number"
                min="1"
                max="14"
                {...register('weekly_workout_target', { valueAsNumber: true })}
              />
            </Field>
          </div>

          <Field label="Short Bio / Focus Mantra" htmlFor="set-bio" error={errors.bio?.message}>
            <Textarea id="set-bio" placeholder="Building consistency one day at a time." {...register('bio')} />
          </Field>

          <div className="flex justify-end pt-2">
            <Button type="submit" loading={isSubmitting} disabled={!configured && !isGuest}>
              <Save className="h-4 w-4" />
              Save Preferences
            </Button>
          </div>
        </form>
      </GlassCard>

      <GlassCard className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-emerald-500/15 border border-emerald-400/25 flex items-center justify-center">
              <Database className="h-5 w-5 text-emerald-400" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Storage Mode</h2>
              <p className="text-xs text-slate-400">
                {isGuest
                  ? 'Local browser storage (not synced across devices)'
                  : 'PostgreSQL with Row Level Security enforced'}
              </p>
            </div>
          </div>
          <Badge tone={isGuest ? 'blue' : configured ? 'emerald' : 'amber'}>
            {!isGuest && configured && <CheckCircle2 className="h-3 w-3" />}
            {isGuest ? 'Guest (Local)' : configured ? 'Connected' : 'Not Configured'}
          </Badge>
        </div>

        {isGuest && (
          <div className="pt-3 border-t border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-slate-200">Reset Guest Data</p>
              <p className="text-xs text-slate-400">
                Clear all tasks, habits, workouts, and study logs stored in this browser.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => setConfirmReset(true)}>
              <RotateCcw className="h-4 w-4" />
              Reset Data
            </Button>
          </div>
        )}

        <div className="pt-3 border-t border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-slate-200">Session</p>
            <p className="text-xs text-slate-400">
              {isGuest
                ? 'Return to sign in or create a cloud-synced account.'
                : 'Sign out of LifeOS on this device.'}
            </p>
          </div>
          <Button variant="danger" size="sm" onClick={handleLogout}>
            <LogOut className="h-4 w-4" />
            {isGuest ? 'Exit Guest Mode' : 'Sign Out'}
          </Button>
        </div>
      </GlassCard>

      <ConfirmDialog
        open={confirmReset}
        title="Reset all local guest data?"
        description="This will permanently clear all study sessions, subjects, workouts, habits, tasks, and preferences stored in this browser."
        confirmLabel="Reset Everything"
        onCancel={() => setConfirmReset(false)}
        onConfirm={handleResetGuest}
      />
    </div>
  )
}
