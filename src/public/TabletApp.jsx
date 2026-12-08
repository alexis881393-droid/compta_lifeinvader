import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  House, Newspaper, BookOpenText, BookmarkSimple, UserCircle, SignOut, MagnifyingGlass, ArrowsClockwise,
  ArrowLeft, ArrowRight, CaretLeft, CaretRight, TextAa, Clock, CalendarCheck, Receipt, LockKey, Check, X, Sparkle,
} from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'
import { money } from '../lib/perms'
import ImageDrop from '../components/ImageDrop'
import Modal from '../components/Modal'

const READ_KEY = 'li_pub_read'
const fmtDate = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })
const fmtLong = (d) => new Date(d).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
const minutes = (w) => Math.max(1, Math.round((w || 0) / 200))
const nf = (n) => Number(n || 0).toLocaleString('fr-FR')

function useNow(ms = 30000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t) }, [ms])
  return now
}

function remaining(until, now) {
  const ms = Math.max(0, new Date(until).getTime() - now)
  const d = Math.floor(ms / 86400000)
  const h = Math.floor((ms % 86400000) / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  return { ms, d, h, m, label: d > 0 ? `${d} j ${h} h` : h > 0 ? `${h} h ${m} min` : `${m} min` }
}

function Avatar({ user, size = 40 }) {
  const name = user.display_name || user.username || '?'
  return (
    <span className="u-av" style={{ width: size, height: size, fontSize: size * 0.42, ...(user.avatar_url ? { backgroundImage: `url(${user.avatar_url})` } : {}) }}>
      {!user.avatar_url && name.charAt(0)}
    </span>
  )
}

/* ---------- Anneau du compte a rebours ---------- */
function Ring({ until, size = 120 }) {
  const now = useNow()
  const r = remaining(until, now)
  const pct = Math.min(1, r.ms / (7 * 86400000))
  const R = 52
  const C = 2 * Math.PI * R
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" aria-hidden>
        <circle cx="60" cy="60" r={R} className="ring-bg" />
        <circle cx="60" cy="60" r={R} className="ring-fg" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} />
      </svg>
      <div className="ring-in"><strong>{r.d > 0 ? r.d : r.h}</strong><small>{r.d > 0 ? (r.d > 1 ? 'jours' : 'jour') : 'heures'}</small></div>
    </div>
  )
}

/* ---------- Cartes ---------- */
function FavBtn({ p, onFav }) {
  return (
    <button className={`fav${p.fav ? ' on' : ''}`} onClick={(e) => { e.stopPropagation(); onFav(p) }} aria-label={p.fav ? 'Retirer des favoris' : 'Ajouter aux favoris'}>
      <BookmarkSimple size={18} weight={p.fav ? 'fill' : 'regular'} />
    </button>
  )
}

function ArticleCard({ p, isNew, onOpen, onFav, big }) {
  return (
    <article className={`a-card${big ? ' big' : ''}`} onClick={() => onOpen(p)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen(p)}>
      <div className="a-img" style={p.cover_url ? { backgroundImage: `url(${p.cover_url})` } : undefined}>
        {isNew && <span className="new-dot">Nouveau</span>}
        <FavBtn p={p} onFav={onFav} />
      </div>
      <div className="a-body">
        <span className="kind-pill art"><Newspaper size={13} weight="bold" /> Article</span>
        <h3>{p.title}</h3>
        {p.summary && <p>{p.summary}</p>}
        <div className="a-meta"><span>{p.author ?? 'La rédaction'}</span><span><Clock size={14} /> {minutes(p.words)} min</span><span>{fmtDate(p.published_at)}</span></div>
      </div>
    </article>
  )
}

function MagCard({ p, isNew, onOpen, onFav, wide }) {
  return (
    <article className={`m-card${wide ? ' wide' : ''}`} onClick={() => onOpen(p)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen(p)}>
      <div className="m-cover" style={p.cover_url ? { backgroundImage: `url(${p.cover_url})` } : undefined}>
        {!p.cover_url && <span className="m-cover-t">{p.title}</span>}
        <span className="m-spine" />
        {isNew && <span className="new-dot">Nouveau</span>}
      </div>
      <div className="m-body">
        <div className="m-top"><span className="kind-pill mag"><BookOpenText size={13} weight="bold" /> Magazine</span><FavBtn p={p} onFav={onFav} /></div>
        <h3>{p.title}</h3>
        {wide && p.summary && <p>{p.summary}</p>}
        {wide && p.preview?.length > 0 && <div className="mag-strip">{p.preview.map((u, i) => <span key={i} style={{ backgroundImage: `url(${u})` }} />)}</div>}
        <div className="a-meta"><span>{p.page_count} pages</span><span>{fmtDate(p.published_at)}</span></div>
      </div>
    </article>
  )
}

const Card = (props) => (props.p.kind === 'magazine' ? <MagCard {...props} wide={props.wide} /> : <ArticleCard {...props} />)

function Empty({ icon: Ico, title, text }) {
  return (
    <div className="app-empty">
      <span className="app-empty-ico"><Ico size={34} weight="duotone" /></span>
      <strong>{title}</strong>
      <p>{text}</p>
    </div>
  )
}

/* ---------- Lecteurs plein ecran ---------- */
function ArticleReader({ pub, onClose, onFav }) {
  const [size, setSize] = useState(() => Number(localStorage.getItem('li_font') || 18))
  const [prog, setProg] = useState(0)
  const box = useRef(null)
  useEffect(() => { localStorage.setItem('li_font', size) }, [size])
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [onClose])
  const onScroll = () => {
    const el = box.current
    setProg(el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight))
  }
  return (
    <div className="reader-sheet" role="dialog" aria-label={pub.title}>
      <div className="reader-top">
        <button className="r-btn" onClick={onClose}><ArrowLeft size={20} /> Fermer</button>
        <div className="reader-tools">
          <button className="r-btn icon" onClick={() => setSize((s) => Math.max(15, s - 1))} aria-label="Réduire le texte"><TextAa size={16} /></button>
          <button className="r-btn icon" onClick={() => setSize((s) => Math.min(24, s + 1))} aria-label="Agrandir le texte"><TextAa size={22} /></button>
          <FavBtn p={pub} onFav={onFav} />
        </div>
        <span className="reader-prog" style={{ transform: `scaleX(${prog})` }} />
      </div>
      <div className="reader-scroll" ref={box} onScroll={onScroll}>
        {pub.cover_url && <div className="reader-hero" style={{ backgroundImage: `url(${pub.cover_url})` }} />}
        <article className="reader-doc" style={{ '--fs': `${size}px` }}>
          <span className="kind-pill art"><Newspaper size={13} weight="bold" /> Article</span>
          <h1>{pub.title}</h1>
          {pub.summary && <p className="reader-lead">{pub.summary}</p>}
          <p className="reader-meta">Par {pub.author ?? 'la rédaction'} · {fmtDate(pub.published_at)} · {minutes(pub.body.split(/\s+/).length)} min de lecture</p>
          <div className="reader-text">{pub.body.split(/\n\s*\n/).filter(Boolean).map((t, i) => <p key={i}>{t}</p>)}</div>
          <div className="reader-end"><span className="li-flat small"><b>Life</b>invader</span><p>Fin de l'article. Merci de ta lecture.</p></div>
        </article>
      </div>
    </div>
  )
}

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

function MagazineReader({ pub, onClose, onFav }) {
  const pages = useMemo(() => pub.pages ?? [], [pub])
  const wide = useWide()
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
    const h = (e) => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [go, onClose])
  const spread = spreads[cur] ?? []
  return (
    <div className="reader-sheet mag-sheet" role="dialog" aria-label={pub.title}>
      <div className="reader-top">
        <button className="r-btn" onClick={onClose}><ArrowLeft size={20} /> Fermer</button>
        <div className="mag-title"><span className="kind-pill mag"><BookOpenText size={13} weight="bold" /> Magazine</span><strong>{pub.title}</strong></div>
        <div className="reader-tools">
          <span className="mag-count">{pages.length ? (spread.length === 2 ? `${spread[0] + 1}-${spread[1] + 1}` : spread[0] + 1) : 0} / {pages.length}</span>
          <FavBtn p={pub} onFav={onFav} />
        </div>
      </div>
      {!pages.length ? <Empty icon={BookOpenText} title="Pas encore de pages" text="Ce numéro est en cours de montage." /> : (
        <>
          <div className="mag-stage">
            <button className="mag-nav" onClick={() => go(-1)} disabled={cur === 0} aria-label="Page précédente"><CaretLeft size={28} /></button>
            <div key={cur} className={`mag-spread${spread.length === 2 ? ' two' : ''}`}>
              {spread.map((k) => <img key={k} src={pages[k]} alt={`Page ${k + 1}`} />)}
            </div>
            <button className="mag-nav" onClick={() => go(1)} disabled={cur === spreads.length - 1} aria-label="Page suivante"><CaretRight size={28} /></button>
          </div>
          <div className="mag-thumbs">
            {pages.map((u, k) => (
              <button key={k} className={spread.includes(k) ? 'on' : ''} onClick={() => setI(spreads.findIndex((s) => s.includes(k)))} aria-label={`Page ${k + 1}`}><img src={u} alt="" loading="lazy" /></button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/* ---------- Vues ---------- */
function Stories({ list, onPick }) {
  if (!list?.length) return null
  return (
    <section className="stories" aria-label="Influenceurs en vedette">
      {list.map((i) => (
        <button key={i.id} className="story" onClick={() => onPick(i)}>
          <span className="story-ring"><span className="story-av" style={i.avatar_url ? { backgroundImage: `url(${i.avatar_url})` } : undefined}>{!i.avatar_url && i.name.charAt(0)}</span></span>
          <span className="story-name">{i.name}</span>
        </button>
      ))}
    </section>
  )
}

function SubMini({ user, onProfile }) {
  const now = useNow()
  const r = remaining(user.sub_until, now)
  const low = r.ms < 86400000
  return (
    <button className={`sub-mini${low ? ' low' : ''}`} onClick={onProfile}>
      <Ring until={user.sub_until} size={74} />
      <div>
        <small>Ton abonnement</small>
        <strong>{r.label} restants</strong>
        <span>{low ? 'Pense à renouveler auprès de Lifeinvader' : `Jusqu'au ${fmtDate(user.sub_until)}`}</span>
      </div>
    </button>
  )
}

function Sponsored({ ads }) {
  return (
    <section className="spons">
      <h2 className="sponsor-title">Sponsorisé</h2>
      {ads === null && <div className="ad skeleton" style={{ height: 220 }} />}
      {ads?.length === 0 && <p className="col-empty">Ton entreprise ici ? Contacte Lifeinvader pour réserver un encart.</p>}
      {ads?.map((a) => (
        <div key={a.id} className="ad">
          <strong className="ad-brand">{a.brand}</strong>
          {a.image_url && <img src={a.image_url} alt={`Publicité ${a.brand}`} loading="lazy" />}
          {a.caption && <p>{a.caption}</p>}
          {a.stalkers > 0 && <small>{nf(a.stalkers)} personnes stalkent {a.brand}</small>}
        </div>
      ))}
    </section>
  )
}

function Home({ feed, side, user, isNew, onOpen, onFav, onProfile, onPickInfl }) {
  const [hero, ...rest] = feed ?? []
  return (
    <div className="home">
      <div className="home-main">
        <Stories list={side.influencers} onPick={onPickInfl} />
        {!feed && <div className="hero-card skeleton" />}
        {feed && !hero && <Empty icon={Sparkle} title="Rien de publié pour l'instant" text="La rédaction prépare les prochains sujets. Tu seras le premier à les lire ici." />}
        {hero && (
          <article className="hero-card" onClick={() => onOpen(hero)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen(hero)}
            style={hero.cover_url ? { backgroundImage: `linear-gradient(0deg, #0e0e10 4%, #0e0e10b0 38%, #0e0e1010 75%), url(${hero.cover_url})` } : undefined}>
            <div className="hero-top"><span className="hero-badge">À la une</span><FavBtn p={hero} onFav={onFav} /></div>
            <div className="hero-txt">
              <span className={`kind-pill ${hero.kind === 'magazine' ? 'mag' : 'art'}`}>{hero.kind === 'magazine' ? <><BookOpenText size={13} weight="bold" /> Magazine</> : <><Newspaper size={13} weight="bold" /> Article</>}</span>
              <h2>{hero.title}</h2>
              {hero.summary && <p>{hero.summary}</p>}
              <span className="hero-cta">{hero.kind === 'magazine' ? 'Feuilleter le numéro' : "Lire l'article"} <ArrowRight size={16} weight="bold" /></span>
            </div>
          </article>
        )}
        {rest.length > 0 && <h2 className="sec-title">Dernières publications</h2>}
        <div className="feed-list">
          {rest.map((p) => <Card key={p.id} p={p} isNew={isNew(p)} onOpen={onOpen} onFav={onFav} wide />)}
        </div>
      </div>
      <aside className="home-side">
        <SubMini user={user} onProfile={onProfile} />
        <Sponsored ads={side.ads} />
      </aside>
    </div>
  )
}

function Grid({ items, kind, isNew, onOpen, onFav, empty }) {
  if (!items) return <div className="grid-cards">{[0, 1, 2, 3].map((i) => <div key={i} className="a-card skeleton" style={{ minHeight: 300 }} />)}</div>
  if (!items.length) return empty
  return (
    <div className={`grid-cards${kind === 'magazine' ? ' shelf' : ''}`}>
      {items.map((p) => <Card key={p.id} p={p} isNew={isNew(p)} onOpen={onOpen} onFav={onFav} />)}
    </div>
  )
}

function Profile({ token, user, onUser, toast }) {
  const now = useNow()
  const r = remaining(user.sub_until, now)
  const [f, setF] = useState({ display: user.display_name ?? '', phone: user.phone ?? '', avatar: user.avatar_url ?? '' })
  const [pw, setPw] = useState({ old: '', next: '', confirm: '' })
  const [pwErr, setPwErr] = useState('')
  const [pays, setPays] = useState(null)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  useEffect(() => { supabase.rpc('pub_payments', { p_token: token }).then(({ data }) => setPays(data ?? [])) }, [token])

  async function saveProfile(e) {
    e.preventDefault()
    const { data, error } = await supabase.rpc('pub_update_profile', { p_token: token, p_display: f.display, p_phone: f.phone, p_avatar: f.avatar || null })
    if (error) return toast(error.message, true)
    onUser(data)
    toast('Profil enregistré')
  }
  async function savePw(e) {
    e.preventDefault()
    setPwErr('')
    if (pw.next !== pw.confirm) return setPwErr('Les deux nouveaux mots de passe ne correspondent pas.')
    const { error } = await supabase.rpc('pub_change_password', { p_token: token, p_old: pw.old, p_new: pw.next })
    if (error) return setPwErr(error.message === 'ancien_mdp_faux' ? 'Mot de passe actuel incorrect.' : error.message === 'mdp_court' ? '4 caractères minimum.' : error.message)
    setPw({ old: '', next: '', confirm: '' })
    toast('Mot de passe modifié')
  }
  const totalPaid = (pays ?? []).reduce((a, p) => a + Number(p.amount), 0)

  return (
    <div className="profile">
      <section className="p-card p-sub">
        <div className="p-sub-main">
          <Ring until={user.sub_until} size={150} />
          <div>
            <span className="p-state"><Check size={14} weight="bold" /> Abonnement actif</span>
            <h2>{r.label} restants</h2>
            <p>Ton accès se termine le <b>{fmtLong(user.sub_until)}</b>.</p>
          </div>
        </div>
        <div className="p-sub-facts">
          <div><CalendarCheck size={20} /><small>Membre depuis</small><strong>{user.created_at ? fmtDate(user.created_at) : '-'}</strong></div>
          <div><Receipt size={20} /><small>Prix de la semaine</small><strong>{money(user.price)}</strong></div>
          <div><Receipt size={20} /><small>Total payé</small><strong>{money(totalPaid)}</strong></div>
        </div>
        <div className="p-renew"><strong>Renouveler</strong><p>{user.contact} Donne ton pseudo <b>@{user.username}</b> à l'employé.</p></div>
        <h3>Historique des paiements</h3>
        {pays === null && <div className="pay-row skeleton" style={{ height: 52 }} />}
        {pays?.length === 0 && <p className="col-empty">Aucun paiement enregistré.</p>}
        <div className="pays">
          {pays?.map((p) => (
            <div key={p.id} className="pay-row">
              <span className="pay-ico"><Receipt size={18} /></span>
              <div><strong>{p.weeks} semaine{p.weeks > 1 ? 's' : ''}</strong><small>{fmtLong(p.created_at)}{p.by ? `, encaissé par ${p.by}` : ''}</small></div>
              <b>{money(p.amount)}</b>
            </div>
          ))}
        </div>
      </section>

      <div className="p-col">
        <form className="p-card form" onSubmit={saveProfile}>
          <h3>Mon compte</h3>
          <div className="p-id"><Avatar user={{ ...user, avatar_url: f.avatar, display_name: f.display }} size={64} /><div><strong>{f.display || user.username}</strong><small>@{user.username}</small></div></div>
          <label>Photo de profil</label>
          <ImageDrop value={f.avatar} onChange={(v) => setF((s) => ({ ...s, avatar: v }))} />
          <label>Nom affiché<input value={f.display} onChange={set('display')} required /></label>
          <label>Téléphone<input value={f.phone} onChange={set('phone')} placeholder="Ex : 555-0187" /></label>
          <button className="btn">Enregistrer mon profil</button>
        </form>
        <form className="p-card form" onSubmit={savePw}>
          <h3><LockKey size={20} /> Mot de passe</h3>
          <label>Mot de passe actuel<input type="password" value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} autoComplete="current-password" required /></label>
          <label>Nouveau mot de passe<input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" required /></label>
          <label>Confirmer<input type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" required /></label>
          {pwErr && <p className="msg">{pwErr}</p>}
          <button className="btn ghost">Changer le mot de passe</button>
          <p className="hint-line">Les autres appareils connectés seront déconnectés.</p>
        </form>
      </div>
    </div>
  )
}

/* ---------- Application ---------- */
const TABS = [
  { key: 'home', label: 'Accueil', icon: House, title: (u) => `Bonjour ${u.display_name || u.username}` },
  { key: 'articles', label: 'Articles', icon: Newspaper, title: () => 'Articles' },
  { key: 'magazines', label: 'Magazines', icon: BookOpenText, title: () => 'Magazines' },
  { key: 'saved', label: 'Favoris', icon: BookmarkSimple, title: () => 'Mes favoris' },
  { key: 'profile', label: 'Profil', icon: UserCircle, title: () => 'Mon profil' },
]

export default function TabletApp({ token, user, onUser, onLogout, onExpired }) {
  const [tab, setTab] = useState('home')
  const [feed, setFeed] = useState(null)
  const [side, setSide] = useState({ ads: null, influencers: null })
  const [open, setOpen] = useState(null)
  const [q, setQ] = useState('')
  const [infl, setInfl] = useState(null)
  const [msg, setMsg] = useState(null)
  const [spin, setSpin] = useState(false)
  const [readIds, setReadIds] = useState(() => new Set(JSON.parse(localStorage.getItem(READ_KEY) || '[]')))

  const toast = useCallback((text, bad) => {
    setMsg({ text, bad, id: Date.now() })
    setTimeout(() => setMsg((m) => (m && Date.now() - m.id > 2400 ? null : m)), 2600)
  }, [])

  const load = useCallback(async () => {
    setSpin(true)
    const [f, s] = await Promise.all([
      supabase.rpc('pub_feed', { p_token: token }),
      supabase.rpc('pub_sidebar', { p_token: token }),
    ])
    setSpin(false)
    if (f.error) return onExpired()
    setFeed(f.data)
    setSide(s.data ?? { ads: [], influencers: [] })
  }, [token, onExpired])
  useEffect(() => { load() }, [load])

  const isNew = useCallback((p) => !readIds.has(p.id) && Date.now() - new Date(p.published_at).getTime() < 7 * 86400000, [readIds])

  async function openPub(p) {
    const { data, error } = await supabase.rpc('pub_read', { p_token: token, p_id: p.id })
    if (error) return toast('Impossible d’ouvrir cette publication.', true)
    setOpen({ ...data, fav: p.fav })
    const n = new Set(readIds); n.add(p.id)
    setReadIds(n)
    localStorage.setItem(READ_KEY, JSON.stringify([...n].slice(-300)))
  }

  async function toggleFav(p) {
    const { data, error } = await supabase.rpc('pub_fav_toggle', { p_token: token, p_id: p.id })
    if (error) return toast('Action impossible pour le moment.', true)
    setFeed((f) => f?.map((x) => (x.id === p.id ? { ...x, fav: data } : x)))
    setOpen((o) => (o && o.id === p.id ? { ...o, fav: data } : o))
    toast(data ? 'Ajouté à tes favoris' : 'Retiré de tes favoris')
  }

  const match = (p) => !q || `${p.title} ${p.summary} ${p.author ?? ''}`.toLowerCase().includes(q.toLowerCase())
  const list = (kind) => feed && feed.filter((p) => (kind === 'saved' ? p.fav : p.kind === kind) && match(p))
  const current = TABS.find((t) => t.key === tab)
  const close = useCallback(() => setOpen(null), [])

  return (
    <div className="tab-app">
      <nav className="rail" aria-label="Navigation">
        <button className="rail-logo" onClick={() => setTab('home')} aria-label="Accueil"><span>L</span></button>
        <div className="rail-items">
          {TABS.map(({ key, label, icon: Ico }) => (
            <button key={key} className={`rail-btn${tab === key ? ' on' : ''}`} onClick={() => { setTab(key); setQ('') }} aria-current={tab === key ? 'page' : undefined}>
              <Ico size={26} weight={tab === key ? 'fill' : 'regular'} />
              <span>{label}</span>
              {key === 'saved' && feed?.some((p) => p.fav) && <i className="rail-count">{feed.filter((p) => p.fav).length}</i>}
            </button>
          ))}
        </div>
        <button className="rail-btn out" onClick={onLogout}><SignOut size={24} /><span>Quitter</span></button>
      </nav>

      <div className="stage">
        <header className="app-top">
          <div className="app-title">
            <span className="li-flat small"><b>Life</b>invader</span>
            <h1>{current.title(user)}</h1>
          </div>
          {tab !== 'profile' && (
            <div className="app-search">
              <MagnifyingGlass size={18} />
              <input placeholder="Rechercher un article, un magazine" value={q} onChange={(e) => setQ(e.target.value)} />
              {q && <button onClick={() => setQ('')} aria-label="Effacer"><X size={16} /></button>}
            </div>
          )}
          <div className="app-actions">
            <button className={`r-btn icon${spin ? ' spin' : ''}`} onClick={load} aria-label="Actualiser"><ArrowsClockwise size={20} /></button>
            <button className="me-btn" onClick={() => setTab('profile')} aria-label="Mon profil">
              <Avatar user={user} size={42} />
              <span><strong>{user.display_name || user.username}</strong><small>Abonné</small></span>
            </button>
          </div>
        </header>

        <main className="app-body">
          {tab === 'home' && (q
            ? <Grid items={feed?.filter(match)} isNew={isNew} onOpen={openPub} onFav={toggleFav} empty={<Empty icon={MagnifyingGlass} title="Aucun résultat" text={`Rien ne correspond à « ${q} ».`} />} />
            : <Home feed={feed} side={side} user={user} isNew={isNew} onOpen={openPub} onFav={toggleFav} onProfile={() => setTab('profile')} onPickInfl={setInfl} />)}
          {tab === 'articles' && <Grid items={list('article')} isNew={isNew} onOpen={openPub} onFav={toggleFav} empty={<Empty icon={Newspaper} title={q ? 'Aucun résultat' : 'Aucun article'} text={q ? `Rien ne correspond à « ${q} ».` : 'Les articles de la rédaction apparaîtront ici.'} />} />}
          {tab === 'magazines' && <Grid kind="magazine" items={list('magazine')} isNew={isNew} onOpen={openPub} onFav={toggleFav} empty={<Empty icon={BookOpenText} title={q ? 'Aucun résultat' : 'Aucun magazine'} text={q ? `Rien ne correspond à « ${q} ».` : 'Les numéros du magazine Lifeinvader arriveront ici.'} />} />}
          {tab === 'saved' && <Grid items={list('saved')} isNew={isNew} onOpen={openPub} onFav={toggleFav} empty={<Empty icon={BookmarkSimple} title="Aucun favori" text="Touche le marque-page sur un article ou un magazine pour le retrouver ici." />} />}
          {tab === 'profile' && <Profile token={token} user={user} onUser={onUser} toast={toast} />}
        </main>
      </div>

      {open?.kind === 'article' && <ArticleReader pub={open} onClose={close} onFav={toggleFav} />}
      {open?.kind === 'magazine' && <MagazineReader pub={open} onClose={close} onFav={toggleFav} />}

      {infl && (
        <Modal title="Influenceur" onClose={() => setInfl(null)}>
          <div className="infl-sheet">
            <span className="story-ring big"><span className="story-av" style={infl.avatar_url ? { backgroundImage: `url(${infl.avatar_url})` } : undefined}>{!infl.avatar_url && infl.name.charAt(0)}</span></span>
            <h2>{infl.name}</h2>
            {infl.handle && <small>@{infl.handle}</small>}
            <p className="infl-count"><b>{nf(infl.followers)}</b> stalkers</p>
            {infl.bio && <p>{infl.bio}</p>}
          </div>
        </Modal>
      )}

      {msg && <div key={msg.id} className={`toast${msg.bad ? ' bad' : ''}`} role="status">{msg.bad ? <X size={16} weight="bold" /> : <Check size={16} weight="bold" />} {msg.text}</div>}
    </div>
  )
}
