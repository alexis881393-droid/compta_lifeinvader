import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import Logo from '../components/Logo'

export default function Login() {
  const { signIn, signUp } = useAuth()
  const [mode, setMode] = useState('login')
  const [pseudo, setPseudo] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    const err = mode === 'login' ? await signIn(pseudo, password) : await signUp(pseudo, password, fullName)
    if (err) setMsg(err)
    setBusy(false)
  }

  return (
    <div className="center-screen">
      <form className="card login" onSubmit={submit}>
        <div className="login-brand"><Logo size="xl" /><span className="tagline">It's not news, it's your life!</span></div>
        <h2>{mode === 'login' ? 'Connexion à la rédaction' : 'Créer un compte employé'}</h2>
        {mode === 'signup' && (
          <input placeholder="Nom RP (ex: John Doe)" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
        )}
        <input placeholder="Pseudo" value={pseudo} onChange={(e) => setPseudo(e.target.value)} autoComplete="username" required />
        <input type="password" placeholder="Mot de passe" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required />
        <button className="btn" disabled={busy}>{mode === 'login' ? 'Se connecter' : "S'inscrire"}</button>
        {msg && <p className="msg">{msg}</p>}
        <p className="switch" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
          {mode === 'login' ? 'Pas de compte ? Inscription' : 'Déjà un compte ? Connexion'}
        </p>
      </form>
    </div>
  )
}
