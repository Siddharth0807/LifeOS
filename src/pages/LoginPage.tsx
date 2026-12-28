import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowRight, ShieldCheck, UserRound } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { BrandLogo } from '../components/AppLayout'
import { SupabaseConfigNotice } from '../components/SupabaseConfigNotice'
import { GlassCard } from '../components/ui/GlassCard'
import { Button } from '../components/ui/Button'
import { Field, Input } from '../components/ui/FormControls'
import { ErrorBanner } from '../components/ui/Feedback'

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
})

type LoginValues = z.infer<typeof loginSchema>

export function LoginPage() {
  const { user, signIn, enterGuestMode, configured } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [serverError, setServerError] = useState<string | null>(null)

  const from = (location.state as { from?: string } | null)?.from || '/dashboard'

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
  })

  if (user) {
    return <Navigate to="/dashboard" replace />
  }

  const onSubmit = async (values: LoginValues) => {
    setServerError(null)
    const { error } = await signIn(values.email, values.password)
    if (error) {
      setServerError(error)
      return
    }
    navigate(from, { replace: true })
  }

  const handleGuest = () => {
    enterGuestMode()
    navigate('/dashboard', { replace: true })
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:py-6">
      <div className="w-full max-w-md space-y-5 animate-fade-in">
        <div className="flex flex-col items-center text-center gap-2.5">
          <BrandLogo />
          <div className="space-y-0.5">
            <h1 className="text-xl font-semibold text-white tracking-tight">Welcome back</h1>
            <p className="text-sm text-slate-400">Sign in to access your unified personal system.</p>
          </div>
        </div>

        {!configured && <SupabaseConfigNotice compact />}

        <GlassCard padding="lg" className="space-y-4">
          {serverError && <ErrorBanner message={serverError} />}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <Field label="Email address" htmlFor="login-email" error={errors.email?.message}>
              <Input
                id="login-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                {...register('email')}
              />
            </Field>

            <Field label="Password" htmlFor="login-password" error={errors.password?.message}>
              <Input
                id="login-password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                {...register('password')}
              />
            </Field>

            <Button type="submit" className="w-full" size="lg" loading={isSubmitting} disabled={!configured}>
              Sign in
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          <div className="relative py-1">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-white/10" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-[#0b132b] px-3 text-[11px] text-slate-500 uppercase tracking-wider">
                or
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <Button type="button" variant="secondary" className="w-full" size="lg" onClick={handleGuest}>
              <UserRound className="h-4 w-4 text-sky-400" />
              Continue as Guest
            </Button>
            <p className="text-center text-[11px] text-slate-500">
              No account needed • Saved locally in this browser
            </p>
          </div>

          <div className="flex items-center justify-center gap-1.5 text-xs text-slate-500 pt-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400/80" />
            Protected by Supabase Auth & PostgreSQL RLS
          </div>
        </GlassCard>

        <p className="text-center text-sm text-slate-400">
          Don&apos;t have an account?{' '}
          <Link to="/register" className="text-sky-400 hover:text-sky-300 font-medium transition-colors">
            Create one
          </Link>
        </p>
      </div>
    </div>
  )
}
