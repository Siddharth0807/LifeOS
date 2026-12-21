import { Database, ExternalLink, Terminal } from 'lucide-react'

export function SupabaseConfigNotice({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={
        compact
          ? 'rounded-xl border border-amber-400/25 bg-amber-500/10 p-3.5 text-xs text-amber-100/90 space-y-1.5'
          : 'rounded-2xl border border-amber-400/25 bg-amber-500/10 p-5 text-sm text-amber-100/90 space-y-3'
      }
    >
      <div className="flex items-start gap-2.5">
        <Database className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold text-amber-200">Supabase backend not configured yet</p>
          <p className="text-amber-100/75 mt-1 leading-relaxed">
            LifeOS never fakes database storage or analytics. Connect a Supabase project to enable
            authentication and persistent PostgreSQL sync across all modules.
          </p>
        </div>
      </div>
      {!compact && (
        <div className="space-y-2 pt-1 text-xs text-slate-300">
          <div className="flex items-start gap-2 rounded-xl bg-slate-950/60 border border-white/10 p-3 font-mono text-[11px] overflow-x-auto">
            <Terminal className="h-3.5 w-3.5 text-sky-400 shrink-0 mt-0.5" />
            <div className="space-y-1 whitespace-pre">
{`cp .env.example .env
# Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
# Run supabase/migrations/0001_initial_schema.sql in Supabase SQL Editor`}
            </div>
          </div>
          <p className="flex items-center gap-1.5 text-slate-400">
            <ExternalLink className="h-3.5 w-3.5 text-sky-400" />
            Full step-by-step instructions are in <code className="text-sky-300">SUPABASE_SETUP.md</code>.
          </p>
        </div>
      )}
    </div>
  )
}
