import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'

const AuthContext = createContext(null)
export const useAuth = () => useContext(AuthContext)

const KEY = 'li_token'
const ERRORS = {
  bad_credentials: 'Pseudo ou mot de passe incorrect.',
  pseudo_pris: 'Ce pseudo est déjà pris.',
  pseudo_invalide: 'Pseudo : 3 à 20 caractères (lettres, chiffres, . _ -).',
  mdp_court: 'Mot de passe trop court (4 caractères minimum).',
}
const readError = (e) => ERRORS[e.message] || e.message

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(KEY))
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(Boolean(localStorage.getItem(KEY)))

  const refresh = useCallback(async () => {
    const t = localStorage.getItem(KEY)
    if (!t) return setProfile(null)
    const { data } = await supabase.rpc('app_me', { p_token: t })
    if (!data) {
      localStorage.removeItem(KEY)
      setToken(null)
    }
    setProfile(data ?? null)
  }, [])

  useEffect(() => {
    refresh().finally(() => setLoading(false))
  }, [refresh])

  async function enter(fn, args) {
    const { data, error } = await supabase.rpc(fn, args)
    if (error) return readError(error)
    localStorage.setItem(KEY, data.token)
    setToken(data.token)
    setProfile(data.member)
    return null
  }

  const value = {
    token,
    profile,
    loading,
    session: token && profile ? { id: profile.id } : null,
    isBoss: profile?.role === 'boss' && profile?.active,
    refresh,
    signIn: (username, password) => enter('app_login', { p_username: username, p_password: password }),
    signUp: (username, password, fullName) =>
      enter('app_register', { p_username: username, p_password: password, p_full_name: fullName }),
    signOut: async () => {
      if (token) await supabase.rpc('app_logout', { p_token: token })
      localStorage.removeItem(KEY)
      setToken(null)
      setProfile(null)
    },
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
