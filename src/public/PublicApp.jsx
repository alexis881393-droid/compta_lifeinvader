import { useCallback, useEffect, useMemo, useState } from 'react'
import { CaretLeft, CaretRight, ArrowLeft, ArrowRight, Newspaper, BookOpenText, SignOut, ArrowsClockwise, LockSimple } from '@phosphor-icons/react'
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

/* ---------- Barre Lifeinvader ---------- */
function TopBar({ user, onHome, onLogout }) {
  const name = user.display_name || user.username
  return (
    <header className="li-bar">
      <div className="li-bar-in">
        <button className="li-wordmark" onClick={onHome} aria-label="Accueil du fil">
          <span className="li-flat"><b>Life</b>invader</span>
          <small>Portray the life you want online</small>
        </button>
        <div className="li-me">
          <span className="li-me-av">{name.charAt(0)}</span>
          <span className="li-me-name">{name}</span>
          <span className="li-sep" />
          <button className="li-out" onClick={onLogout}>Se déconnecter</button>
        </div>
      </div>
    </header>
  )
}

/* ---------- Colonne gauche : influenceurs ---------- */
function Influencers({ list }) {
  return (
    <aside className="col col-left" aria-label="Influenceurs en vedette">
      <h2 className="col-title">Influenceurs en vedette</h2>
      {list === null && [0, 1, 2, 3].map((i) => <div key={i} className="infl-row skeleton" />)}
      {list?.length === 0 && <p className="col-empty">Bientôt ici : les personnalités suivies par Lifeinvader.</p>}
      {list?.map((i) => (
        <div key={i.id} className="infl-row">
          <span className="infl-avatar" style={i.avatar_url ? { backgroundImage: `url(${i.avatar_url})` } : undefined}>{!i.avatar_url && i.name.charAt(0)}</span>
          <div className="infl-text">
            <strong>{i.name}</strong>
            {i.handle && <small>@{i.handle}</small>}
            <span>{Number(i.followers).toLocaleString('fr-FR')} stalkers</span>
          </div>
        </div>
      ))}
    </aside>
  )
}

/* ---------- Colonne droite : sponsorise ---------- */
function Sponsored({ ads }) {
  return (
    <aside className="col col-right" aria-label="Publicités">
      <h2 className="sponsor-title">Sponsorisé</h2>
      {ads === null && [0, 1].map((i) => <div key={i} className="ad skeleton" style={{ height: 200 }} />)}
      {ads?.length === 0 && <p className="col-empty">Ton entreprise ici ? Contacte Lifeinvader pour réserver un encart.</p>}
      {ads?.map((a) => (
        <div key={a.id} className="ad">
          <strong className="ad-brand">{a.brand}</strong>
          {a.image_url && <img src={a.image_url} alt={`Publicité ${a.brand}`} loading="lazy" />}
          {a.caption && <p>{a.caption}</p>}
          {a.stalkers > 0 && <small>{Number(a.stalkers).toLocaleString('fr-FR')} personnes stalkent {a.brand}</small>}
        </div>
      ))}
    </aside>
  )
}

/* ---------- Cartes du fil ---------- */
function PostHead({ p, verb }) {
  return (
    <header className="post-head">
      <span className="post-av">L</span>
      <div>
        <p><b>Lifeinvader</b> {verb}</p>
        <small>{p.author ? `Par ${p.author}, ` : ''}{fmtDate(p.published_at)}</small>
      </div>
    </header>
  )
}

function ArticlePost({ p, onOpen }) {
  return (
    <article className="post post-article reveal" onClick={onOpen} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
      <PostHead p={p} verb="a publié un article" />
      {p.cover_url && <div className="post-img"><img src={p.cover_url} alt="" loading="lazy" /></div>}
      <div className="post-body">
        <span className="kind-pill art"><Newspaper size={13} weight="bold" /> Article</span>
        <h3>{p.title}</h3>
        {p.summary && <p>{p.summary}</p>}
        <span className="read-more">Lire l'article <ArrowRight size={15} weight="bold" /></span>
      </div>
    </article>
  )
}

function MagazinePost({ p, onOpen }) {
  return (
    <article className="post post-mag reveal" onClick={onOpen} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
      <PostHead p={p} verb="a sorti un nouveau numéro" />
      <div className="mag-card">
        <div className="mag-cover" style={p.cover_url ? { backgroundImage: `url(${p.cover_url})` } : undefined}>
          {!p.cover_url && <span className="mag-cover-title">{p.title}</span>}
          <span className="mag-spine" />
        </div>
        <div className="mag-info">
          <span className="kind-pill mag"><BookOpenText size={13} weight="bold" /> Magazine</span>
          <h3>{p.title}</h3>
          {p.summary && <p>{p.summary}</p>}
          {p.preview?.length > 0 && (
            <div className="mag-strip">
              {p.preview.map((u, i) => <span key={i} style={{ backgroundImage: `url(${u})` }} />)}
            </div>
          )}
          <div className="mag-foot">
            <small>{p.page_count} pages</small>
            <span className="btn small"><BookOpenText size={16} /> Feuilleter</span>
          </div>
        </div>
      </div>
    </article>
  )
}

/* ---------- Lecture d'un article ---------- */
function ArticleView({ pub, onBack }) {
  return (
    <article className="reader-article post">
      <button className="back" onClick={onBack}><ArrowLeft size={16} /> Retour au fil</button>
      {pub.cover_url && <img className="reader-cover" src={pub.cover_url} alt="" />}
      <span className="kind-pill art"><Newspaper size={13} weight="bold" /> Article</span>
      <h1>{pub.title}</h1>
      {pub.summary && <p className="reader-lead">{pub.summary}</p>}
      <p className="reader-meta">Par {pub.author ?? 'la rédaction'}, le {fmtDate(pub.published_at)}</p>
      <div className="reader-body">
        {pub.body.split(/\n\s*\n/).filter(Boolean).map((para, i) => <p key={i}>{para}</p>)}
      </div>
    </article>
  )
}

/* ---------- Liseuse de magazine (double page) ---------- */
function useWide() {
  const q = '(min-width: 1000px)'
  const [wide, setWide] = useState(() => window.matchMedia(q).matches)
  useEffect(() => {
    const m = window.matchMedia(q)
    const h = () => setWide(m.matches)
    m.addEventListener('change', h)
    return () => m.removeEventListener('change', h)
  }, [])
  return wide
}

function MagazineView({ pub, onBack }) {
  const pages = useMemo(() => pub.pages ?? [], [pub])
  const wide = useWide()
  // couverture seule, puis pages par deux en grand ecran
  const spreads = useMemo(() => {
    if (!wide) return pages.map((_, i) => [i])
    const s = [[0]]
    for (let i = 1; i < pages.length; i += 2) s.push(i + 1 < pages.length ? [i, i + 1] : [i])
    return s
  }, [pages, wide])
  const [i, setI] = useState(0)
  const cur = Math.min(i, Math.max(0, spreads.length - 1))
  const go = useCallback((d) => setI((n) => Math.min(spreads.length - 1, Math.max(0, n + d))), [spreads.length])
  useEffect(() => {
    const h = (e) => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); if (e.key === 'Escape') onBack() }
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [go, onBack])

  if (!pages.length) return <div className="empty"><strong>Ce magazine n'a pas encore de pages.</strong></div>
  const spread = spreads[cur]
  return (
    <div className="mag-reader">
      <div className="mag-bar">
        <button className="back" onClick={onBack}><ArrowLeft size={16} /> Retour au fil</button>
        <div className="mag-title"><span className="kind-pill mag"><BookOpenText size={13} weight="bold" /> Magazine</span><strong>{pub.title}</strong></div>
        <span className="mag-count">{spread.length === 2 ? `Pages ${spread[0] + 1}-${spread[1] + 1}` : `Page ${spread[0] + 1}`} sur {pages.length}</span>
      </div>
      <div className="mag-stage">
        <button className="mag-nav" onClick={() => go(-1)} disabled={cur === 0} aria-label="Page précédente"><CaretLeft size={26} /></button>
        <div key={cur} className={`mag-spread${spread.length === 2 ? ' two' : ''}`}>
          {spread.map((k) => <img key={k} src={pages[k]} alt={`Page ${k + 1}`} />)}
        </div>
        <button className="mag-nav" onClick={() => go(1)} disabled={cur === spreads.length - 1} aria-label="Page suivante"><CaretRight size={26} /></button>
      </div>
      <div className="mag-thumbs">
        {pages.map((u, k) => (
          <button key={k} className={spread.includes(k) ? 'on' : ''} onClick={() => setI(spreads.findIndex((s) => s.includes(k)))} aria-label={`Aller à la page ${k + 1}`}>
            <img src={u} alt="" loading="lazy" />
          </button>
        ))}
      </div>
    </div>
  )
}

/* ---------- Application kiosque ---------- */
function Kiosk({ token, user, onLogout, onExpired }) {
  const [feed, setFeed] = useState(null)
  const [side, setSide] = useState({ ads: null, influencers: null })
  const [filter, setFilter] = useState('all')
  const [open, setOpen] = useState(null)

  useEffect(() => {
    supabase.rpc('pub_feed', { p_token: token }).then(({ data, error }) => {
      if (error) return onExpired()
      setFeed(data)
    })
    supabase.rpc('pub_sidebar', { p_token: token }).then(({ data }) => setSide(data ?? { ads: [], influencers: [] }))
  }, [token, onExpired])

  async function read(p) {
    const { data, error } = await supabase.rpc('pub_read', { p_token: token, p_id: p.id })
    if (error) return onExpired()
    setOpen(data)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const close = useCallback(() => setOpen(null), [])

  const shown = (feed ?? []).filter((p) => filter === 'all' || p.kind === filter)
  const reading = open?.kind === 'magazine'

  return (
    <div className="li-app">
      <TopBar user={user} onHome={close} onLogout={onLogout} />
      {reading ? (
        <main className="li-full"><MagazineView pub={open} onBack={close} /></main>
      ) : (
        <div className="li-cols">
          <Influencers list={side.influencers} />
          <main className="col col-main">
            {open ? <ArticleView pub={open} onBack={close} /> : (
              <>
                <section className="feed-head">
                  <div>
                    <h1>Fil d'actualité</h1>
                    <p>Abonné jusqu'au {fmtDateTime(user.sub_until)}</p>
                  </div>
                  <div className="seg small">
                    {[['all', 'Tout'], ['article', 'Articles'], ['magazine', 'Magazines']].map(([k, l]) => (
                      <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>
                    ))}
                  </div>
                </section>
                {!feed && [0, 1].map((i) => <div key={i} className="post skeleton" style={{ height: 360 }} />)}
                {feed && shown.length === 0 && (
                  <div className="post empty-post"><strong>Rien de publié pour l'instant</strong><p>La rédaction prépare les prochains sujets.</p></div>
                )}
                {shown.map((p) => p.kind === 'magazine'
                  ? <MagazinePost key={p.id} p={p} onOpen={() => read(p)} />
                  : <ArticlePost key={p.id} p={p} onOpen={() => read(p)} />)}
              </>
            )}
          </main>
          <Sponsored ads={side.ads} />
        </div>
      )}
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
