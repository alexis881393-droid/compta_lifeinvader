import { useCallback, useEffect, useState } from 'react'
import { CaretLeft, CaretRight, ArrowLeft, Newspaper, BookOpenText, SignOut, ArrowsClockwise, LockSimple } from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'
import { money } from '../lib/perms'
import Logo from '../components/Logo'

const KEY = 'li_pub_token'
const ERRORS = {
  bad_credentials: 'Pseudo ou mot de passe incorrect.',
  pseudo_pris: 'Ce pseudo est déjà pris.',
  pseudo_invalide: 'Pseudo : 3 à 20 caractères (lettres, chiffres, . _ -).',
  mdp_court: 'Mot de passe trop court (4 caractères minimum).',
}
const fmtDate = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })
const fmtDateTime = (d) => new Date(d).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

/* ---------- Connexion / inscription ---------- */
function Auth({ onEnter }) {
  const [mode, setMode] = useState('signup')
  const [f, setF] = useState({ username: '', password: '', display: '', phone: '' })
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [info, setInfo] = useState(null)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  useEffect(() => { supabase.rpc('pub_info').then(({ data }) => setInfo(data)) }, [])

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    const { data, error } = mode === 'login'
      ? await supabase.rpc('pub_login', { p_username: f.username, p_password: f.password })
      : await supabase.rpc('pub_register', { p_username: f.username, p_password: f.password, p_display: f.display, p_phone: f.phone })
    setBusy(false)
    if (error) return setMsg(ERRORS[error.message] || error.message)
    onEnter(data.token, data.user)
  }

  return (
    <div className="pub-auth">
      <section className="pub-auth-side">
        <Logo size="xl" />
        <p className="tagline">It's not news, it's your life!</p>
        <h1>Toute l'actu de la ville, sur ta tablette.</h1>
        <p className="sub">Articles exclusifs et magazines de la rédaction Lifeinvader.{info?.price != null && ` Abonnement : ${money(info.price)} par semaine.`}</p>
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
              ? `Il a pris fin le ${fmtDate(user.sub_until)}. Renouvelle ta semaine auprès de Lifeinvader pour retrouver les articles et magazines.`
              : 'Ton compte est créé. Pour lire les articles et magazines, contacte Lifeinvader et règle ta semaine d\'abonnement.'}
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

/* ---------- Lecture d'un article ---------- */
function ArticleView({ pub }) {
  return (
    <article className="reader-article">
      {pub.cover_url && <img className="reader-cover" src={pub.cover_url} alt="" />}
      <span className="pub-kind k-article"><Newspaper size={14} /> Article</span>
      <h1>{pub.title}</h1>
      {pub.summary && <p className="reader-lead">{pub.summary}</p>}
      <p className="reader-meta">Par {pub.author ?? 'la rédaction'}, le {fmtDate(pub.published_at)}</p>
      <div className="reader-body">
        {pub.body.split(/\n\s*\n/).filter(Boolean).map((para, i) => <p key={i}>{para}</p>)}
      </div>
    </article>
  )
}

/* ---------- Lecture d'un magazine ---------- */
function MagazineView({ pub }) {
  const pages = pub.pages ?? []
  const [i, setI] = useState(0)
  const go = useCallback((d) => setI((n) => Math.min(pages.length - 1, Math.max(0, n + d))), [pages.length])
  useEffect(() => {
    const h = (e) => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1) }
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [go])
  if (!pages.length) return <div className="empty"><strong>Ce magazine n'a pas encore de pages.</strong></div>
  return (
    <div className="mag">
      <div className="mag-head">
        <div><span className="pub-kind k-magazine"><BookOpenText size={14} /> Magazine</span><h1>{pub.title}</h1></div>
        <span className="mag-count">Page {i + 1} sur {pages.length}</span>
      </div>
      <div className="mag-stage">
        <button className="mag-nav" onClick={() => go(-1)} disabled={i === 0} aria-label="Page précédente"><CaretLeft size={26} /></button>
        <img key={i} className="mag-page" src={pages[i]} alt={`Page ${i + 1}`} />
        <button className="mag-nav" onClick={() => go(1)} disabled={i === pages.length - 1} aria-label="Page suivante"><CaretRight size={26} /></button>
      </div>
      <div className="mag-thumbs">
        {pages.map((u, k) => (
          <button key={k} className={k === i ? 'on' : ''} onClick={() => setI(k)} aria-label={`Aller à la page ${k + 1}`}><img src={u} alt="" loading="lazy" /></button>
        ))}
      </div>
    </div>
  )
}

/* ---------- Kiosque ---------- */
function Kiosk({ token, user, onLogout, onExpired }) {
  const [feed, setFeed] = useState(null)
  const [filter, setFilter] = useState('all')
  const [open, setOpen] = useState(null)

  useEffect(() => {
    supabase.rpc('pub_feed', { p_token: token }).then(({ data, error }) => {
      if (error) return onExpired()
      setFeed(data)
    })
  }, [token, onExpired])

  async function read(p) {
    const { data, error } = await supabase.rpc('pub_read', { p_token: token, p_id: p.id })
    if (error) return onExpired()
    setOpen(data)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const shown = (feed ?? []).filter((p) => filter === 'all' || p.kind === filter)
  const [hero, ...rest] = shown

  return (
    <div className="paper">
      <header className="pub-top">
        <button className="pub-brand" onClick={() => setOpen(null)} aria-label="Accueil"><Logo size="md" /></button>
        <div className="pub-user">
          <span>Abonné jusqu'au <b>{fmtDateTime(user.sub_until)}</b></span>
          <button className="btn small ghost" onClick={onLogout}><SignOut size={16} /> Quitter</button>
        </div>
      </header>
      <main className="content reader">
        {open ? (
          <>
            <button className="back" onClick={() => setOpen(null)}><ArrowLeft size={16} /> Retour au kiosque</button>
            {open.kind === 'magazine' ? <MagazineView pub={open} /> : <ArticleView pub={open} />}
          </>
        ) : (
          <>
            <div className="kiosk-head">
              <h1>Bonjour {user.display_name || user.username}</h1>
              <div className="chips">
                {[['all', 'Tout'], ['article', 'Articles'], ['magazine', 'Magazines']].map(([k, l]) => (
                  <button key={k} className={`chip-btn${filter === k ? ' on' : ''}`} onClick={() => setFilter(k)}>{l}</button>
                ))}
              </div>
            </div>
            {!feed && <div className="kiosk-hero skeleton" />}
            {feed && shown.length === 0 && (
              <div className="empty"><strong>Rien de publié pour l'instant</strong><p>La rédaction prépare les prochains sujets. Reviens bientôt.</p></div>
            )}
            {hero && (
              <article className="kiosk-hero spot" onClick={() => read(hero)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && read(hero)}
                style={hero.cover_url ? { backgroundImage: `linear-gradient(0deg, #0e0e10f5 10%, #0e0e1030 70%), url(${hero.cover_url})` } : undefined}>
                <span className={`pub-kind k-${hero.kind}`}>{hero.kind === 'magazine' ? <><BookOpenText size={14} /> Magazine</> : <><Newspaper size={14} /> Article</>}</span>
                <h2>{hero.title}</h2>
                {hero.summary && <p>{hero.summary}</p>}
                <small>{hero.author ?? 'La rédaction'} · {fmtDate(hero.published_at)}</small>
              </article>
            )}
            <div className="pub-grid">
              {rest.map((p, idx) => (
                <article key={p.id} className="pub-card spot reveal" style={{ '--d': `${Math.min(idx, 8) * 50}ms` }} onClick={() => read(p)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && read(p)}>
                  <div className="pub-cover" style={p.cover_url ? { backgroundImage: `url(${p.cover_url})` } : undefined}>
                    <span className={`pub-kind k-${p.kind}`}>{p.kind === 'magazine' ? <BookOpenText size={14} /> : <Newspaper size={14} />}{p.kind === 'magazine' ? 'Magazine' : 'Article'}</span>
                  </div>
                  <div className="pub-body">
                    <strong>{p.title}</strong>
                    {p.summary && <p>{p.summary}</p>}
                    <small>{p.author ?? 'La rédaction'} · {fmtDate(p.published_at)}{p.kind === 'magazine' ? ` · ${p.page_count} pages` : ''}</small>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </main>
      <footer className="foot"><Logo size="sm" /> <span>It's not news, it's your life!</span></footer>
    </div>
  )
}

export default function PublicApp() {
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
  return <Kiosk token={token} user={user} onLogout={logout} onExpired={refresh} />
}
