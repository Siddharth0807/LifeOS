import type { ReactNode } from 'react'
import { AlertCircle, Loader2, type LucideIcon } from 'lucide-react'
import { cn } from '../../lib/cn'
import { GlassCard } from './GlassCard'

type BadgeTone = 'neutral' | 'blue' | 'purple' | 'emerald' | 'amber' | 'rose'

const badgeTones: Record<BadgeTone, string> = {
  neutral: 'bg-slate-800/80 text-slate-300 border-slate-600/40',
  blue: 'bg-blue-500/14 text-sky-300 border-blue-400/30',
  purple: 'bg-violet-500/14 text-violet-300 border-violet-400/30',
  emerald: 'bg-emerald-500/14 text-emerald-300 border-emerald-400/30',
  amber: 'bg-amber-500/14 text-amber-300 border-amber-400/30',
  rose: 'bg-rose-500/14 text-rose-300 border-rose-400/30',
}

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode
  tone?: BadgeTone
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium border whitespace-nowrap',
        badgeTones[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string
  subtitle?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-white">{title}</h1>
        {subtitle && <p className="text-sm text-slate-400 mt-1">{subtitle}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2.5">{action}</div>}
    </div>
  )
}

export function StatCard({
  label,
  value,
  sublabel,
  icon: Icon,
  accent = 'blue',
}: {
  label: string
  value: string | number
  sublabel?: string
  icon: LucideIcon
  accent?: 'blue' | 'purple' | 'emerald' | 'amber' | 'sky'
}) {
  const accentStyles = {
    blue: 'from-blue-500/20 to-blue-500/5 text-blue-400 border-blue-400/20',
    sky: 'from-sky-500/20 to-sky-500/5 text-sky-400 border-sky-400/20',
    purple: 'from-violet-500/20 to-violet-500/5 text-violet-400 border-violet-400/20',
    emerald: 'from-emerald-500/20 to-emerald-500/5 text-emerald-400 border-emerald-400/20',
    amber: 'from-amber-500/20 to-amber-500/5 text-amber-400 border-amber-400/20',
  }

  return (
    <GlassCard interactive className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-400 tracking-wide">{label}</p>
        <p className="text-2xl font-semibold text-white mt-2 tabular-nums tracking-tight truncate">
          {value}
        </p>
        {sublabel && <p className="text-xs text-slate-500 mt-1 truncate">{sublabel}</p>}
      </div>
      <div
        className={cn(
          'h-10 w-10 rounded-xl bg-gradient-to-br border flex items-center justify-center shrink-0',
          accentStyles[accent],
        )}
      >
        <Icon className="h-5 w-5" />
      </div>
    </GlassCard>
  )
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon
  title: string
  description: string
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center py-10 px-4 rounded-2xl border border-dashed border-slate-700/60 bg-slate-900/25',
        className,
      )}
    >
      <div className="h-12 w-12 rounded-2xl bg-slate-800/70 border border-slate-700/60 flex items-center justify-center mb-3.5">
        <Icon className="h-5 w-5 text-slate-400" />
      </div>
      <h3 className="text-sm font-medium text-slate-200">{title}</h3>
      <p className="text-xs text-slate-400 max-w-sm mt-1 leading-relaxed">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function LoadingState({ label = 'Loading data...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 gap-3 text-slate-400">
      <Loader2 className="h-6 w-6 animate-spin text-blue-400" />
      <p className="text-sm">{label}</p>
    </div>
  )
}

export function ErrorBanner({
  message,
  onRetry,
  className,
}: {
  message: string
  onRetry?: () => void
  className?: string
}) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-rose-500/12 border border-rose-500/30 text-rose-200 text-sm',
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="text-xs font-medium text-rose-200 hover:text-white underline underline-offset-4 cursor-pointer self-start sm:self-center shrink-0"
        >
          Retry
        </button>
      )}
    </div>
  )
}
