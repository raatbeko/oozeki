import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

export interface Profile {
  id: string
  email: string | null
  full_name: string | null
  avatar_url: string | null
  is_admin: boolean
}

interface AuthState {
  ready: boolean
  session: Session | null
  profile: Profile | null
  signIn: (returnTo?: string) => Promise<void>
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthState>({
  ready: false,
  session: null,
  profile: null,
  signIn: async () => {},
  signOut: async () => {},
})

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!supabase)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const uid = session?.user.id
  useEffect(() => {
    if (!supabase || !uid) {
      setProfile(null)
      return
    }
    supabase
      .from('profiles')
      .select('id,email,full_name,avatar_url,is_admin')
      .eq('id', uid)
      .maybeSingle()
      .then(({ data }) => setProfile((data as Profile | null) ?? null))
  }, [uid])

  const signIn = async (returnTo?: string) => {
    if (!supabase) return
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + (returnTo ?? window.location.pathname + window.location.search) },
    })
  }
  const signOut = async () => {
    await supabase?.auth.signOut()
  }

  return <Ctx.Provider value={{ ready, session, profile, signIn, signOut }}>{children}</Ctx.Provider>
}

export const useAuth = () => useContext(Ctx)

/** Сервердеги API'ге кирген колдонуучунун токени менен суроо. */
export async function authedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token
  const headers = new Headers(init.headers)
  if (token) headers.set('authorization', `Bearer ${token}`)
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json')
  return fetch(path, { ...init, headers })
}
