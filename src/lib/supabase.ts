import { createClient } from '@supabase/supabase-js'
import type { Database } from '../types/database.types'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
const AUTH_STORAGE_KEY = 'la30-auth'

// Limpia tokens corruptos o incompletos antes de inicializar el cliente Auth
// para evitar errores 400 (Invalid Refresh Token) en arranques posteriores.
try {
  const rawAuth = window.localStorage.getItem(AUTH_STORAGE_KEY)
  if (rawAuth) {
    const parsed = JSON.parse(rawAuth) as {
      access_token?: string
      refresh_token?: string
      currentSession?: { refresh_token?: string }
    } | null
    const hasRefreshToken = Boolean(
      parsed &&
        (parsed.refresh_token || parsed.currentSession?.refresh_token),
    )
    if (!hasRefreshToken) {
      window.localStorage.removeItem(AUTH_STORAGE_KEY)
    }
  }
} catch {
  window.localStorage.removeItem(AUTH_STORAGE_KEY)
}

export const supabase = createClient<Database>(url, key, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    storageKey: AUTH_STORAGE_KEY,
    storage: window.localStorage,
  },
})