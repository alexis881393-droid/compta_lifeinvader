import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  House, Newspaper, BookOpenText, BookmarkSimple, UserCircle, SignOut, MagnifyingGlass, ArrowsClockwise,
  ArrowLeft, CaretLeft, CaretRight, TextAa, Clock, CalendarCheck, Receipt, LockKey, Check, X, Sparkle,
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

// Carte unique du fil : vignette carree a gauche, titre et presentation a droite. Meme taille pour tout.
function Card({ p, isNew, onOpen, onFav }) {
  const mag = p.kind === 'magazine'
  const thumb = p.cover_url || (mag ? p.preview?.[0] : null)
  return (
    <article className={`pcard${mag ? ' is-mag' : ''}`} onClick={() => onOpen(p)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen(p)}>
      <div className="pcard-thumb" style={thumb ? { backgroundImage: `url(${thumb})` } : undefined}>
        {!thumb && <span className="pcard-ph">{mag ? <BookOpenText size={34} weight="duotone" /> : <Newspaper size={34} weight="duotone" />}</span>}
        {mag && <span className="m-spine" />}
        {isNew && <span className="new-dot">Nouveau</span>}
      </div>
      <div className="pcard-body">
        <div className="pcard-top">
          <span className={`kind-pill ${mag ? 'mag' : 'art'}`}>{mag ? <><BookOpenText size={13} weight="bold" /> Magazine</> : <><Newspaper size={13} weight="bold" /> Article</>}</span>
          <FavBtn p={p} onFav={onFav} />
        </div>
        <h3>{p.title}</h3>
        {p.summary && <p>{p.summary}</p>}
        <div className="a-meta">
          {mag ? <span>{p.page_count} pages</span> : <><span>{p.author ?? 'La rédaction'}</span><span><Clock size={14} /> {minutes(p.words)} min</span></>}
          <span>{fmtDate(p.published_at)}</span>
        </div>
      </div>
    </article>
  )
}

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

// Taille du livre ouvert (deux pages 3:4 cote a cote) pour tenir dans la zone disponible
function useBookSize(ref) {
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      const r = el.getBoundingClientRect()
      const h = Math.min(r.height, (r.width / 2) * (4 / 3))
      setSize({ w: Math.floor(h * 0.75), h: Math.floor(h) })
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return size
}

// Liseuse facon vrai magazine : couverture fermee, puis feuilles qui tournent en 3D
function MagazineReader({ pub, onClose, onFav }) {
  const pages = useMemo(() => {
    const inner = pub.pages ?? []
    if (pub.cover_url) return [pub.cover_url, ...inner]
    return inner
  }, [pub])
  // feuille k : recto = page 2k, verso = page 2k+1
  const sheets = useMemo(() => {
    const s = []
    for (let i = 0; i < pages.length; i += 2) s.push([pages[i], pages[i + 1] ?? null])
    return s
  }, [pages])
  const n = sheets.length
  const [leaf, setLeaf] = useState(0) // nombre de feuilles tournees
  const [turning, setTurning] = useState(null)
  const area = useRef(null)
  const { w, h } = useBookSize(area)
  const timer = useRef(0)

  const go = useCallback((d) => {
    const next = Math.min(n, Math.max(0, leaf + d))
    if (next === leaf) return
    setTurning(d > 0 ? leaf : next)
    setLeaf(next)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setTurning(null), 900)
  }, [leaf, n])
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    const k = (e) => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [go, onClose])

  // glisser du doigt sur la tablette
  const start = useRef(null)
  const onDown = (e) => { start.current = e.clientX }
  const onUp = (e) => {
    if (start.current == null) return
    const dx = e.clientX - start.current
    start.current = null
    if (Math.abs(dx) > 40) return go(dx < 0 ? 1 : -1)
    const r = e.currentTarget.getBoundingClientRect()
    go(e.clientX > r.left + r.width / 2 ? 1 : -1)
  }

  // ferme : couverture centree ; fin : 4e de couverture centree
  const shift = leaf === 0 ? -w / 2 : leaf === n ? w / 2 : 0
  const label = leaf === 0 ? 'Couverture' : leaf === n ? 'Fin du numéro' : `Pages ${2 * leaf}-${2 * leaf + 1} / ${pages.length}`

  return (
    <div className="reader-sheet mag-sheet" role="dialog" aria-label={pub.title}>
      <div className="reader-top">
        <button className="r-btn" onClick={onClose}><ArrowLeft size={20} /> Fermer</button>
        <div className="mag-title"><span className="kind-pill mag"><BookOpenText size={13} weight="bold" /> Magazine</span><strong>{pub.title}</strong></div>
        <div className="reader-tools">
          <span className="mag-count">{label}</span>
          <FavBtn p={pub} onFav={onFav} />
        </div>
      </div>
      {!pages.length ? <Empty icon={BookOpenText} title="Pas encore de pages" text="Ce numéro est en cours de montage." /> : (
        <>
          <div className="book-stage">
            <button className="mag-nav" onClick={() => go(-1)} disabled={leaf === 0} aria-label="Page précédente"><CaretLeft size={28} /></button>
            <div className="book-area" ref={area}>
              {w > 0 && (
                <div className="book" style={{ width: w * 2, height: h, transform: `translateX(${shift}px)` }}
                  onPointerDown={onDown} onPointerUp={onUp}>
                  {sheets.map(([front, back], k) => {
                    const flipped = k < leaf
                    const z = turning === k ? n + 5 : flipped ? k + 1 : n - k
                    return (
                      <div key={k} className={`sheet${flipped ? ' flipped' : ''}`} style={{ zIndex: z }}>
                        <div className="face front">
                          <img src={front} alt={k === 0 ? 'Couverture' : `Page ${2 * k + 1}`} draggable={false} />
                          <span className="shade" />
                        </div>
                        <div className="face back">
                          {back ? <img src={back} alt={`Page ${2 * k + 2}`} draggable={false} /> : <div className="back-cover"><span className="li-flat small"><b>Life</b>invader</span></div>}
                          <span className="shade" />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
            <button className="mag-nav" onClick={() => go(1)} disabled={leaf === n} aria-label="Page suivante"><CaretRight size={28} /></button>
          </div>
          <div className="mag-thumbs">
            {pages.map((u, i) => {
              const target = i === 0 ? 0 : Math.min(n, Math.floor((i + 1) / 2))
              return <button key={i} className={target === leaf ? 'on' : ''} onClick={() => go(target - leaf)} aria-label={`Page ${i + 1}`}><img src={u} alt="" loading="lazy" /></button>
            })}
          </div>
          {leaf === 0 && <p className="book-hint">Touche la couverture pour ouvrir le magazine</p>}
        </>
      )}
    </div>
  )
}

/* ---------- Vues ---------- */
function Featured({ list, onPick }) {
  return (
    <section className="featured">
      <h2 className="sponsor-title">Influenceurs en vedette</h2>
      {list === null && [0, 1, 2, 3].map((i) => <div key={i} className="infl-row skeleton" style={{ height: 64 }} />)}
      {list?.length === 0 && <p className="col-empty">Aucun influenceur en vedette pour le moment.</p>}
      {list?.map((i) => (
        <button key={i.id} className="infl-row" onClick={() => onPick(i)}>
          <span className="story-ring"><span className="story-av sm" style={i.avatar_url ? { backgroundImage: `url(${i.avatar_url})` } : undefined}>{!i.avatar_url && i.name.charAt(0)}</span></span>
          <span className="infl-row-txt">
            <strong>{i.name}</strong>
            <small>{i.handle ? `@${i.handle} · ` : ''}{nf(i.followers)} stalkers</small>
          </span>
          <CaretRight size={16} className="infl-row-go" />
        </button>
      ))}
    </section>
  )
}

function Sponsored({ ads }) {
  return (
    <section className="spons">
      <h2 className="sponsor-title">Sponsorisé</h2>
      {ads === null && <div className="spx-box skeleton" style={{ height: 220 }} />}
      {ads?.length === 0 && <p className="col-empty">Ton entreprise ici ? Contacte Lifeinvader pour réserver un encart.</p>}
      {ads?.map((a) => (
        <div key={a.id} className="spx-box">
          <strong className="spx-brand">{a.brand}</strong>
          {a.image_url && <img src={a.image_url} alt={`Publicité ${a.brand}`} loading="lazy" />}
          {a.caption && <p>{a.caption}</p>}
          {a.stalkers > 0 && <small>{nf(a.stalkers)} personnes stalkent {a.brand}</small>}
        </div>
      ))}
    </section>
  )
}

const FILTERS = [
  { key: 'all', label: 'Tout' },
  { key: 'article', label: 'Articles', icon: Newspaper },
  { key: 'magazine', label: 'Magazines', icon: BookOpenText },
]

function Feed({ feed, q, saved, isNew, onOpen, onFav }) {
  const [filter, setFilter] = useState('all')
  const items = feed && feed.filter((p) =>
    (!saved || p.fav) && (filter === 'all' || p.kind === filter) &&
    (!q || `${p.title} ${p.summary} ${p.author ?? ''}`.toLowerCase().includes(q.toLowerCase())))
  return (
    <div className="feed-col">
      <div className="chips">
        {FILTERS.map(({ key, label, icon: Ico }) => (
          <button key={key} className={`chip${filter === key ? ' on' : ''}`} onClick={() => setFilter(key)}>
            {Ico && <Ico size={16} weight={filter === key ? 'fill' : 'regular'} />} {label}
            {feed && <i>{feed.filter((p) => (!saved || p.fav) && (key === 'all' || p.kind === key)).length}</i>}
          </button>
        ))}
      </div>
      {!feed && <div className="feed-list">{[0, 1, 2, 3].map((i) => <div key={i} className="pcard skeleton" />)}</div>}
      {items && !items.length && (q
        ? <Empty icon={MagnifyingGlass} title="Aucun résultat" text={`Rien ne correspond à « ${q} ».`} />
        : saved
          ? <Empty icon={BookmarkSimple} title="Aucun favori" text="Touche le marque-page sur un article ou un magazine pour le retrouver ici." />
          : <Empty icon={Sparkle} title="Rien de publié pour l'instant" text="La rédaction prépare les prochains sujets. Tu seras le premier à les lire ici." />)}
      <div className="feed-list">
        {items?.map((p) => <Card key={p.id} p={p} isNew={isNew(p)} onOpen={onOpen} onFav={onFav} />)}
      </div>
    </div>
  )
}

function Home({ side, onPickInfl, ...feedProps }) {
  return (
    <div className="home">
      <aside className="home-left"><Featured list={side.influencers} onPick={onPickInfl} /></aside>
      <Feed {...feedProps} />
      <aside className="home-side"><Sponsored ads={side.ads} /></aside>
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
          {tab === 'home' && <Home side={side} onPickInfl={setInfl} feed={feed} q={q} isNew={isNew} onOpen={openPub} onFav={toggleFav} />}
          {tab === 'saved' && <div className="saved-wrap"><Feed saved feed={feed} q={q} isNew={isNew} onOpen={openPub} onFav={toggleFav} /></div>}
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
