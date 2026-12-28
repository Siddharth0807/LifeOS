import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowRight, CheckCircle2, UserRound } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { BrandLogo } from '../components/AppLayout'
import { SupabaseConfigNotice } from '../components/SupabaseConfigNotice'
import { GlassCard } from '../components/ui/GlassCard'
import { Button } from '../components/ui/Button'
import { Field, Input } from '../components/ui/FormControls'
import { ErrorBanner } from '../components/ui/Feedback'

const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Enter your full name').max(80, 'Name is too long'),
    email: z.string().trim().email('Enter a valid email address'),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  })

type RegisterValues = z.infer<typeof registerSchema>

export function RegisterPage() {
  const { user, signUp, enterGuestMode, configured } = useAuth()
  const navigate = useNavigate()
  const [serverError, setServerError] = useState<string | null>(null)
  const [confirmationSent, setConfirmationSent] = useState(false)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
  })

  if (user) {
    return <Navigate to="/dashboard" replace />
  }

  const onSubmit = async (values: RegisterValues) => {
    setServerError(null)
    const { error, needsConfirmation } = await signUp(values.email, values.password, values.fullName)
    if (error) {
      setServerError(error)
      return
    }
    if (needsConfirmation) {
      setConfirmationSent(true)
    } else {
      navigate('/dashboard', { replace: true })
    }
  }

  const handleGuest = () => {
    enterGuestMode()
    navigate('/dashboard', { replace: true })
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:py-6">
      <div className="w-full max-w-md space-y-4 animate-fade-in">
        <div className="flex flex-col items-center text-center gap-2.5">
          <BrandLogo />
          <div className="space-y-0.5">
            <h1 className="text-xl font-semibold text-white tracking-tight">Create your LifeOS account</h1>
            <p className="text-sm text-slate-400">One private workspace for study, fitness, habits & tasks.</p>
          </div>
        </div>

        {!configured && <SupabaseConfigNotice compact />}

        <GlassCard padding="md" className="space-y-3.5">
          {confirmationSent ? (
            <div className="text-center py-4 space-y-3">
              <div className="h-12 w-12 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center mx-auto">
                <CheckCircle2 className="h-6 w-6 text-emerald-400" />
              </div>
              <h2 className="text-base font-semibold text-white">Check your email</h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                We sent a verification link to your inbox. Confirm your account, then sign in to launch
                LifeOS.
              </p>
              <Link to="/login" className="inline-block pt-2">
                <Button variant="secondary">Return to Sign in</Button>
              </Link>
            </div>
          ) : (
            <>
              {serverError && <ErrorBanner message={serverError} />}

              <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
                <Field label="Full name" htmlFor="reg-name" error={errors.fullName?.message}>
                  <Input
                    id="reg-name"
                    type="text"
                    autoComplete="name"
                    placeholder="Aarav Sharma"
                    {...register('fullName')}
                  />
                </Field>

                <Field label="Email address" htmlFor="reg-email" error={errors.email?.message}>
                  <Input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    {...register('email')}
                  />
                </Field>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Password" htmlFor="reg-password" error={errors.password?.message}>
                    <Input
                      id="reg-password"
                      type="password"
                      autoComplete="new-password"
                      placeholder="6+ characters"
                      {...register('password')}
                    />
                  </Field>

                  <Field
                    label="Confirm password"
                    htmlFor="reg-confirm"
                    error={errors.confirmPassword?.message}
                  >
                    <Input
                      id="reg-confirm"
                      type="password"
                      autoComplete="new-password"
                      placeholder="Repeat password"
                      {...register('confirmPassword')}
                    />
                  </Field>
                </div>

                <Button type="submit" className="w-full" size="lg" loading={isSubmitting} disabled={!configured}>
                  Create account
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>

              <div className="relative py-0.5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-white/10" />
                </div>
                <div className="relative flex justify-center">
                  <span className="bg-[#0b132b] px-3 text-[11px] text-slate-500 uppercase tracking-wider">
                    or
                  </span>
                </div>
              </div>

              <Button type="button" variant="secondary" className="w-full" onClick={handleGuest}>
                <UserRound className="h-4 w-4 text-sky-400" />
                Continue as Guest
              </Button>
            </>
          )}
        </GlassCard>

        <p className="text-center text-sm text-slate-400">
          Already have an account?{' '}
          <Link to="/login" className="text-sky-400 hover:text-sky-300 font-medium transition-colors">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  )
}
