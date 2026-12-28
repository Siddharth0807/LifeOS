import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  BarChart3,
  BookOpen,
  CalendarCheck2,
  CheckSquare,
  Dumbbell,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  X,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { cn } from '../lib/cn'

const navItems = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/study', label: 'Study Hub', icon: BookOpen },
  { to: '/fitness', label: 'Fitness', icon: Dumbbell },
  { to: '/habits', label: 'Habits', icon: CalendarCheck2 },
  { to: '/planner', label: 'Planner', icon: CheckSquare },
  { to: '/insights', label: 'Insights', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export function BrandLogo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-sky-400/20 via-blue-500/20 to-violet-500/25 border border-blue-400/35 flex items-center justify-center shadow-[0_0_18px_-4px_rgba(59,130,246,0.55)]">
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none">
          <path
            d="M7 5v14h10"
            stroke="url(#lifeos-grad)"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="16.5" cy="7.5" r="2.3" fill="#38bdf8" />
          <defs>
            <linearGradient id="lifeos-grad" x1="7" y1="5" x2="17" y2="19" gradientUnits="userSpaceOnUse">
              <stop stopColor="#38bdf8" />
              <stop offset="1" stopColor="#8b5cf6" />
            </linearGradient>
          </defs>
        </svg>
      </div>
      <div className="leading-none">
        <span className="text-[15px] font-semibold tracking-tight text-white">LifeOS</span>
        <span className="block text-[10px] text-slate-400 tracking-wide mt-0.5">Personal System</span>
      </div>
    </div>
  )
}

export function AppLayout() {
  const { user, profile, isGuest, signOut, timezone } = useAuth()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)

  const displayName = profile?.full_name || user?.email?.split('@')[0] || (isGuest ? 'Guest User' : 'User')
  const initials = displayName
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  const handleLogout = async () => {
    await signOut()
    navigate('/login')
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 glass-sidebar border-r sticky top-0 h-screen px-4 py-5">
        <div className="px-2 mb-7">
          <BrandLogo />
        </div>

        <nav className="flex-1 space-y-1" aria-label="Primary Navigation">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'group flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150',
                  isActive
                    ? 'bg-gradient-to-r from-blue-500/20 to-violet-500/12 text-white border border-blue-400/25 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] border border-transparent',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={cn(
                      'h-4 w-4 shrink-0 transition-colors',
                      isActive ? 'text-sky-400' : 'text-slate-500 group-hover:text-slate-300',
                    )}
                  />
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="pt-4 mt-4 border-t border-white/8 space-y-3">
          <div className="flex items-center gap-3 px-2">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-blue-500/30 to-violet-500/30 border border-blue-400/25 flex items-center justify-center text-xs font-semibold text-sky-100 shrink-0">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-slate-100 truncate">{displayName}</p>
              <p className="text-[11px] text-slate-500 truncate">
                {isGuest ? 'Guest • Local storage' : timezone}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            {isGuest ? 'Exit Guest Mode' : 'Sign out'}
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="lg:hidden sticky top-0 z-30 glass-sidebar border-b px-4 h-14 flex items-center justify-between">
        <BrandLogo />
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation menu"
          className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/8 cursor-pointer"
        >
          <Menu className="h-5 w-5" />
        </button>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm animate-fade-in"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="glass-elevated w-72 max-w-[82vw] h-full p-4 flex flex-col border-r border-white/10"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-1 mb-6">
              <BrandLogo />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/8 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1">
              {navItems.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-blue-500/20 text-white border border-blue-400/25'
                        : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent',
                    )
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-4 flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-rose-300 bg-rose-500/10 border border-rose-500/20 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              {isGuest ? 'Exit Guest Mode' : 'Sign out'}
            </button>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-8 max-w-[1440px] w-full mx-auto pb-20 lg:pb-10">
        {isGuest && (
          <div className="mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-2.5 rounded-xl bg-sky-500/10 border border-sky-400/25 text-xs text-sky-100">
            <span>
              <strong className="font-semibold text-sky-300">Guest Mode:</strong> Your data is saved
              locally in this browser only — sign in anytime for Supabase cloud sync.
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="self-start sm:self-center font-medium text-sky-300 hover:text-white underline underline-offset-4 cursor-pointer shrink-0"
            >
              Sign in / Create account
            </button>
          </div>
        )}
        <div className="animate-fade-in">
          <Outlet />
        </div>
      </main>

      {/* Mobile Bottom Quick Nav */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-20 glass-sidebar border-t px-2 py-1.5 grid grid-cols-5 gap-1"
        aria-label="Quick navigation"
      >
        {navItems.slice(0, 5).map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium gap-1 transition-colors',
                isActive ? 'text-sky-400 bg-blue-500/12' : 'text-slate-500 hover:text-slate-300',
              )
            }
          >
            <Icon className="h-4 w-4" />
            <span className="truncate max-w-full">{label.replace(' Hub', '')}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
