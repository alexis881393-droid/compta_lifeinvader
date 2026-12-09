import Splash from './Splash'
import { useCallback, useEffect, useState } from 'react'
import { SignOut, ArrowsClockwise, LockSimple } from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'
import { money } from '../lib/perms'
import Logo from '../components/Logo'
import TabletApp from './TabletApp'
import { BouquetPicker } from './Bouquets'
import { priceOf } from '../lib/bouquets'

const KEY = 'li_pub_token'
const ERRORS = {
  bad_credentials: 'Pseudo ou mot de passe incorrect.',
  pseudo_pris: 'Ce pseudo est déjà pris.',
  pseudo_invalide: 'Pseudo : 3 à 20 caractères (lettres, chiffres, . _ -).',
  mdp_court: 'Mot de passe trop court (4 caractères minimum).',
}
const fmtDate = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })

/* ---------- Connexion / inscription ---------- */
function Auth({ onEnter }) {
  const [mode, setMode] = useState('signup')
  const [f, setF] = useState({ username: '', password: '', display: '', phone: '' })
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [info, setInfo] = useState(null)
  const [wanted, setWanted] = useState([])
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  useEffect(() => { supabase.rpc('pub_info').then(({ data }) => setInfo(data)) }, [])

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    const { data, error } = mode === 'login'
      ? await supabase.rpc('pub_login', { p_username: f.username, p_password: f.password })
      : await supabase.rpc('pub_register', { p_username: f.username, p_password: f.password, p_display: f.display, p_phone: f.phone })
    if (error) { setBusy(false); return setMsg(ERRORS[error.message] || error.message) }
    let user = data.user
    // bouquets choisis a l'inscription : envoyes comme demande a la compta
    if (mode === 'signup' && wanted.length) {
      const r = await supabase.rpc('pub_set_wanted', { p_token: data.token, p_wanted: wanted })
      if (r.data) user = r.data
    }
    setBusy(false)
    onEnter(data.token, user)
  }

  return (
    <div className="pub-auth">
      <section className="pub-auth-side">
        <Logo size="xl" />
        <p className="tagline">It's not news, it's your life!</p>
        <h1>Toute l'actu de la ville, sur ta tablette.</h1>
        <p className="sub">Les magazines et vidéos exclusifs de Lifeinvader. Abonnements dès {money(Math.min(priceOf(info?.prices, 'mag'), priceOf(info?.prices, 'tv')))} par semaine, et {Number(info?.free_magazines ?? 2)} magazines offerts à l'inscription.</p>
      </section>
      <form className="login pub-form" onSubmit={submit}>
        <div className="seg">
          <button type="button" className={mode === 'signup' ? 'on' : ''} onClick={() => setMode('signup')}>Créer un compte</button>
          <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>Se connecter</button>
        </div>
        {mode === 'signup' && (
          <>
            <label className="field">Nom affiché<input value={f.display} onChange={set('display')} placeholder="Ex : Tyrone Vasquez" required /></label>
            <label className="field">Téléphone (facultatif)<input value={f.phone} onChange={set('phone')} placeholder="Ex : 555-0187" /></label>
            <div className="field">Tes bouquets (facultatif, tu pourras changer plus tard)
              <BouquetPicker prices={info?.prices} value={wanted} onChange={setWanted} />
            </div>
          </>
        )}
        <label className="field">Pseudo<input value={f.username} onChange={set('username')} autoComplete="username" required /></label>
        <label className="field">Mot de passe<input type="password" value={f.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required /></label>
        <button className="btn" disabled={busy}>{mode === 'login' ? 'Se connecter' : 'Créer mon compte'}</button>
        {msg && <p className="msg">{msg}</p>}
      </form>
    </div>
  )
}

/* ---------- En attente de paiement ---------- */
function Pending({ user, onRefresh, onLogout }) {
  const [busy, setBusy] = useState(false)
  const expired = user.sub_until && !user.suspended
  return (
    <div className="center-screen">
      <div className="pub-pending">
        <span className="lock"><LockSimple size={30} weight="duotone" /></span>
        <Logo size="md" />
        <h1>{user.suspended ? 'Accès suspendu' : expired ? 'Ton abonnement a expiré' : `Bienvenue ${user.display_name || user.username}`}</h1>
        <p className="lead-text">
          {user.suspended
            ? 'Ton accès à la tablette a été suspendu. Contacte Lifeinvader pour régulariser ta situation.'
            : expired
              ? `Il a pris fin le ${fmtDate(user.sub_until)}. Renouvelle ta semaine auprès de Lifeinvader pour retrouver les magazines.`
              : 'Ton compte est créé. Pour lire les magazines, contacte Lifeinvader et règle ta semaine d\'abonnement.'}
        </p>
        {!user.suspended && (
          <div className="price-tag">
            <strong>{money(user.price)}</strong>
            <span>par semaine</span>
          </div>
        )}
        {user.contact && <p className="contact">{user.contact}</p>}
        <p className="ref">Donne ce pseudo à l'employé : <b>@{user.username}</b></p>
        <div className="row center">
          <button className="btn" disabled={busy} onClick={async () => { setBusy(true); await onRefresh(); setBusy(false) }}>
            <ArrowsClockwise size={18} /> J'ai payé, vérifier mon accès
          </button>
          <button className="btn ghost" onClick={onLogout}><SignOut size={18} /> Se déconnecter</button>
        </div>
      </div>
    </div>
  )
}

export default function PublicApp() {
  const [splash, setSplash] = useState(true)
  const endSplash = useCallback(() => setSplash(false), [])
  return <>{splash && <Splash onDone={endSplash} />}<PublicRoot /></>
}

function PublicRoot() {
  const [token, setToken] = useState(() => localStorage.getItem(KEY))
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(Boolean(localStorage.getItem(KEY)))

  const refresh = useCallback(async () => {
    const t = localStorage.getItem(KEY)
    if (!t) return setUser(null)
    const { data } = await supabase.rpc('pub_me', { p_token: t })
    if (!data) { localStorage.removeItem(KEY); setToken(null) }
    setUser(data ?? null)
  }, [])

  useEffect(() => { refresh().finally(() => setLoading(false)) }, [refresh])
  useEffect(() => { document.title = 'Lifeinvader · Tablette' }, [])

  async function logout() {
    if (token) await supabase.rpc('pub_logout', { p_token: token })
    localStorage.removeItem(KEY)
    setToken(null)
    setUser(null)
  }

  if (loading) return <div className="center-screen"><Logo size="lg" /></div>
  if (!user) return <Auth onEnter={(t, u) => { localStorage.setItem(KEY, t); setToken(t); setUser(u) }} />
  if (!user.active) return <Pending user={user} onRefresh={refresh} onLogout={logout} />
  return <TabletApp token={token} user={user} onUser={setUser} onLogout={logout} onExpired={refresh} />
}
