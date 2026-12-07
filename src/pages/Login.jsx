import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { cleanPseudo, pseudoToEmail, validPseudo } from '../lib/pseudo'

export default function Login() {
  const [mode, setMode] = useState('login')
  const [pseudo, setPseudo] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setMsg('')
    if (!validPseudo(pseudo)) return setMsg('Pseudo : 3 à 20 caractères (lettres, chiffres, . _ -).')
    setBusy(true)
    const email = pseudoToEmail(pseudo)
    const res =
      mode === 'login'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password, options: { data: { full_name: fullName, username: cleanPseudo(pseudo) } } })
    if (res.error)
      setMsg(
        res.error.message.includes('Invalid login') ? 'Pseudo ou mot de passe incorrect.'
        : res.error.message.includes('already registered') ? 'Ce pseudo est déjà pris.'
        : res.error.message,
      )
    else if (mode === 'signup' && !res.data.session)
      setMsg('Compte créé. Désactive "Confirm email" dans Supabase puis connecte-toi.')
    setBusy(false)
  }

  return (
    <div className="center-screen">
      <form className="card login" onSubmit={submit}>
        <div className="brand big">
          <span className="brand-dot" /> LIFE<b>INVADER</b>
        </div>
        <h2>{mode === 'login' ? 'Connexion' : 'Créer un compte employé'}</h2>
        {mode === 'signup' && (
          <input placeholder="Nom RP (ex: John Doe)" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
        )}
        <input placeholder="Pseudo" value={pseudo} onChange={(e) => setPseudo(e.target.value)} autoComplete="username" required />
        <input type="password" placeholder="Mot de passe (6+ caractères)" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} required />
        <button className="btn" disabled={busy}>{mode === 'login' ? 'Se connecter' : "S'inscrire"}</button>
        {msg && <p className="msg">{msg}</p>}
        <p className="switch" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
          {mode === 'login' ? 'Pas de compte ? Inscription' : 'Déjà un compte ? Connexion'}
        </p>
      </form>
    </div>
  )
}
