import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { isSupabaseConfigured, requireSupabase, supabase } from '../lib/supabase'
import { DEFAULT_TIMEZONE } from '../lib/date'
import {
  GUEST_USER_ID,
  getGuestModeFlag,
  readGuestDb,
  resetGuestDb,
  setGuestModeFlag,
} from '../lib/guestStore'
import type { Profile } from '../types/database'

export interface AppUser {
  id: string
  email?: string
}

interface AuthContextValue {
  user: AppUser | null
  session: Session | null
  profile: Profile | null
  loading: boolean
  configured: boolean
  isGuest: boolean
  timezone: string
  refreshProfile: () => Promise<void>
  enterGuestMode: () => void
  resetGuestData: () => void
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  signUp: (email: string, password: string, fullName: string) => Promise<{ error: string | null; needsConfirmation: boolean }>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

const GUEST_USER: AppUser = {
  id: GUEST_USER_ID,
  email: 'Local browser session',
}

function mapAuthError(message: string): string {
  const lower = message.toLowerCase()
  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email or password. Please check your credentials and try again.'
  }
  if (lower.includes('email not confirmed')) {
    return 'Please confirm your email address before signing in. Check your inbox for the verification link.'
  }
  if (lower.includes('already registered') || lower.includes('user already exists')) {
    return 'An account with this email already exists. Try signing in instead.'
  }
  if (lower.includes('password should be at least')) {
    return 'Password must be at least 6 characters long.'
  }
  if (lower.includes('rate limit')) {
    return 'Too many attempts. Please wait a moment and try again.'
  }
  return message
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<AppUser | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [isGuest, setIsGuest] = useState(false)
  const [loading, setLoading] = useState(true)

  const activateGuestSession = useCallback(() => {
    setGuestModeFlag(true)
    setSession(null)
    setUser(GUEST_USER)
    setProfile(readGuestDb().profile)
    setIsGuest(true)
    setLoading(false)
  }, [])

  const fetchProfile = useCallback(async (userId: string) => {
    if (userId === GUEST_USER_ID) {
      setProfile(readGuestDb().profile)
      return
    }
    if (!supabase) return
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle()

    if (error) {
      console.error('Failed to load profile:', error.message)
      return
    }
    if (data) {
      setProfile(data as Profile)
    } else {
      const fallback = {
        id: userId,
        timezone: DEFAULT_TIMEZONE,
        daily_study_target_minutes: 240,
        weekly_workout_target: 4,
      }
      const { data: created } = await supabase.from('profiles').upsert(fallback).select().maybeSingle()
      if (created) setProfile(created as Profile)
    }
  }, [])

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      if (getGuestModeFlag()) {
        activateGuestSession()
      } else {
        setLoading(false)
      }
      return
    }

    let mounted = true

    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return
      if (error) {
        console.error('Auth session error:', error.message)
      }
      if (data.session?.user) {
        setGuestModeFlag(false)
        setIsGuest(false)
        setSession(data.session)
        setUser(data.session.user as User)
        void fetchProfile(data.session.user.id)
      } else if (getGuestModeFlag()) {
        activateGuestSession()
        return
      }
      setLoading(false)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return
      if (nextSession?.user) {
        setGuestModeFlag(false)
        setIsGuest(false)
        setSession(nextSession)
        setUser(nextSession.user)
        void fetchProfile(nextSession.user.id)
      } else if (!getGuestModeFlag()) {
        setSession(null)
        setUser(null)
        setProfile(null)
        setIsGuest(false)
      }
      setLoading(false)
    })

    return () => {
      mounted = false
      listener.subscription.unsubscribe()
    }
  }, [fetchProfile, activateGuestSession])

  const refreshProfile = useCallback(async () => {
    if (isGuest) {
      setProfile(readGuestDb().profile)
    } else if (user) {
      await fetchProfile(user.id)
    }
  }, [user, isGuest, fetchProfile])

  const enterGuestMode = useCallback(() => {
    activateGuestSession()
  }, [activateGuestSession])

  const resetGuestData = useCallback(() => {
    const empty = resetGuestDb()
    setProfile(empty.profile)
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    try {
      const client = requireSupabase()
      const { error } = await client.auth.signInWithPassword({ email: email.trim(), password })
      if (error) return { error: mapAuthError(error.message) }
      setGuestModeFlag(false)
      setIsGuest(false)
      return { error: null }
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Sign in failed.' }
    }
  }, [])

  const signUp = useCallback(async (email: string, password: string, fullName: string) => {
    try {
      const client = requireSupabase()
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            timezone: DEFAULT_TIMEZONE,
          },
        },
      })
      if (error) return { error: mapAuthError(error.message), needsConfirmation: false }
      const needsConfirmation = Boolean(data.user && !data.session)
      if (!needsConfirmation) {
        setGuestModeFlag(false)
        setIsGuest(false)
      }
      return { error: null, needsConfirmation }
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Registration failed.', needsConfirmation: false }
    }
  }, [])

  const signOut = useCallback(async () => {
    if (isGuest) {
      setGuestModeFlag(false)
      setIsGuest(false)
      setProfile(null)
      setSession(null)
      setUser(null)
      return
    }
    if (supabase) {
      await supabase.auth.signOut()
    }
    setGuestModeFlag(false)
    setIsGuest(false)
    setProfile(null)
    setSession(null)
    setUser(null)
  }, [isGuest])

  const timezone = profile?.timezone || DEFAULT_TIMEZONE

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        loading,
        configured: isSupabaseConfigured,
        isGuest,
        timezone,
        refreshProfile,
        enterGuestMode,
        resetGuestData,
        signIn,
        signUp,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
