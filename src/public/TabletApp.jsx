import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  House, BookOpenText, BookmarkSimple, UserCircle, SignOut, MagnifyingGlass, ArrowsClockwise,
  ArrowLeft, MagnifyingGlassPlus, MagnifyingGlassMinus, CalendarCheck, Receipt, LockKey, Check, X, Sparkle, Smiley,
  Megaphone, ArrowRight, ArrowSquareOut, PushPin, Star, Play, FilmSlate, Crown, LockSimple, Gift,
} from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'
import { money } from '../lib/perms'
import ImageDrop from '../components/ImageDrop'
import Modal from '../components/Modal'
import { UNIVERSES, universeOf } from '../lib/universes'
import LtvPlus, { Player as LtvPlayer } from './Ltv'
import { Upsell, MyBouquets } from './Bouquets'
import { TvPromo, MagPromo } from './Locked'
import { bouquetOf, periodOf } from '../lib/bouquets'
import { ltvCat, ytThumb } from '../lib/ltv'
import Contacts from './Contacts'

const READ_KEY = 'li_pub_read'
const fmtDate = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })
const fmtLong = (d) => new Date(d).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
const nf = (n) => Number(n || 0).toLocaleString('fr-FR')

function Avatar({ user, size = 40 }) {
  const name = user.display_name || user.username || '?'
  return (
    <span className="u-av" style={{ width: size, height: size, fontSize: size * 0.42, ...(user.avatar_url ? { backgroundImage: `url(${user.avatar_url})` } : {}) }}>
      {!user.avatar_url && name.charAt(0)}
    </span>
  )
}

/* ---------- Anneau du compte a rebours ---------- */
/* ---------- Cartes ---------- */
function FavBtn({ p, onFav }) {
  return (
    <button className={`fav${p.fav ? ' on' : ''}`} onClick={(e) => { e.stopPropagation(); onFav(p) }} aria-label={p.fav ? 'Retirer des favoris' : 'Ajouter aux favoris'}>
      <BookmarkSimple size={18} weight={p.fav ? 'fill' : 'regular'} />
    </button>
  )
}

/* ---------- Reactions emoji ---------- */
const EMOJIS = [
  ['like', '👍', "J'aime"], ['love', '❤️', "J'adore"], ['haha', '😂', 'Haha'], ['wow', '😮', 'Wouah'],
  ['sad', '😢', 'Triste'], ['angry', '😡', 'En colère'], ['fire', '🔥', 'Chaud'],
]

function Reactions({ p, onReact, down, label }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  const counts = p.reactions || {}
  const shown = EMOJIS.filter(([k]) => counts[k] > 0)
  useEffect(() => {
    const card = box.current?.closest('.pcard, .poster')
    card?.classList.toggle('pop-open', open)
    if (!open) return
    const out = (e) => { if (!box.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', out)
    return () => document.removeEventListener('pointerdown', out)
  }, [open])
  const stop = (e) => e.stopPropagation()
  return (
    <div className="reacts" ref={box} onClick={stop} onKeyDown={stop} onPointerDown={stop} onDoubleClick={stop}>
      {shown.map(([k, e, t]) => (
        <button key={k} className={`react-chip${p.my_reaction === k ? ' on' : ''}`} onClick={() => onReact(p, k)} title={t}>
          <span className="emo">{e}</span><b>{counts[k]}</b>
        </button>
      ))}
      <div className="react-add-wrap">
        <button className={`react-add${open ? ' on' : ''}`} onClick={() => setOpen((o) => !o)} aria-label="Réagir" aria-expanded={open}>
          <Smiley size={18} weight={open ? 'fill' : 'regular'} />{(label || !shown.length) && <span>{label || 'Réagir'}</span>}
        </button>
        {open && (
          <div className={`react-pop${down ? ' down' : ''}`} role="menu">
            {EMOJIS.map(([k, e, t], i) => (
              <button key={k} className={p.my_reaction === k ? 'on' : ''} style={{ animationDelay: `${i * 25}ms` }}
                onClick={() => { onReact(p, k); setOpen(false) }} title={t} aria-label={t}>{e}</button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// Carte unique du fil : vignette carree a gauche, titre et presentation a droite. Meme taille pour tout.
// Carte magazine : la couverture en grand, titre et description montent par le bas au survol
function Card({ p, isNew, onOpen, onFav, onReact }) {
  const thumb = p.cover_url || p.preview?.[0]
  const u = universeOf(p.universe)
  return (
    <article className={`poster${p.locked ? ' locked' : ''}`} style={u ? { '--c': u.color } : undefined} onClick={() => onOpen(p)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen(p)}>
      <div className="poster-cover">
        {thumb ? <img src={thumb} alt={p.title} loading="lazy" draggable={false} /> : <span className="pcard-ph"><BookOpenText size={40} weight="duotone" /></span>}
        <span className="poster-spine" />
        <span className="poster-shine" />
        {isNew && <span className="new-dot">Nouveau</span>}
        {p.locked && <span className="poster-lock"><LockSimple size={22} weight="fill" /><b>Life Magazine</b></span>}
        {p.free && <span className="poster-free"><Gift size={13} weight="fill" /> Offert</span>}
        <FavBtn p={p} onFav={onFav} />
      </div>
      <div className="poster-info">
        <div className="poster-meta">{u && <span className="poster-uni">{u.label}</span>}<span>{p.page_count} pages · {fmtDate(p.published_at)}</span></div>
        <h3>{p.title}</h3>
        {p.summary && <p>{p.summary}</p>}
        <Reactions p={p} onReact={onReact} />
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
// Format des pages : A4 portrait (210 x 297 mm), ratio 1:1,414
const A4 = Math.SQRT2

// Taille du livre ouvert (deux pages A4 cote a cote) pour tenir dans la zone disponible
function useBookSize(ref) {
  const [size, setSize] = useState({ w: 0, h: 0, aw: 0, ah: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      const r = el.getBoundingClientRect()
      const h = Math.min(r.height, (r.width / 2) * A4)
      setSize({ w: Math.floor(h / A4), h: Math.floor(h), aw: r.width, ah: r.height })
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return size
}

const ZMIN = 1
const ZMAX = 4
const clampN = (v, a, b) => Math.min(b, Math.max(a, v))

// Une face de feuille : image entiere (jamais coupee) sur un fond flou de la meme image
function Face({ src, alt, side }) {
  // format proche de l'A4 (moins de 6 % d'ecart) : l'image remplit toute la page, sans bande
  const [fill, setFill] = useState(true)
  const onLoad = (e) => {
    const r = e.currentTarget.naturalHeight / e.currentTarget.naturalWidth
    setFill(Math.abs(r - A4) / A4 < 0.06)
  }
  return (
    <div className={`face ${side}${fill ? ' fill' : ''}`}>
      {src ? (
        <>
          {!fill && <span className="face-bg" style={{ backgroundImage: `url(${src})` }} />}
          <img src={src} alt={alt} draggable={false} onLoad={onLoad} />
        </>
      ) : <div className="back-cover"><span className="li-flat small"><b>Life</b>invader</span></div>}
      <span className="shade" />
    </div>
  )
}

// Liseuse facon vrai magazine : couverture fermee, puis feuilles qui tournent en 3D, avec zoom
export function MagazineReader({ pub, onClose, onFav, onReact, preview }) {
  const pages = useMemo(() => {
    const inner = pub.pages ?? []
    return pub.cover_url ? [pub.cover_url, ...inner] : inner
  }, [pub])
  // feuille k : recto = page 2k, verso = page 2k+1
  const sheets = useMemo(() => {
    const s = []
    for (let i = 0; i < pages.length; i += 2) s.push([pages[i], pages[i + 1] ?? null])
    return s
  }, [pages])
  const n = sheets.length
  const [leaf, setLeaf] = useState(0)
  const [turning, setTurning] = useState(null)
  const [z, setZ] = useState({ s: 1, x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const area = useRef(null)
  const { w, h, aw, ah } = useBookSize(area)
  const timer = useRef(0)

  // garde la page visible : on ne peut pas deplacer plus loin que le bord du zoom
  const bound = useCallback((s, x, y) => {
    const mx = Math.max(0, (w * 2 * s - aw) / 2) + 40
    const my = Math.max(0, (h * s - ah) / 2) + 40
    return s === 1 ? { s, x: 0, y: 0 } : { s, x: clampN(x, -mx, mx), y: clampN(y, -my, my) }
  }, [w, h, aw, ah])

  // zoom vers un point (coordonnees ecran) : le point sous le curseur reste fixe
  const zoomTo = useCallback((s2, cx, cy) => {
    setZ((cur) => {
      const s = clampN(typeof s2 === 'function' ? s2(cur.s) : s2, ZMIN, ZMAX)
      const r = area.current.getBoundingClientRect()
      const px = (cx ?? r.left + r.width / 2) - (r.left + r.width / 2)
      const py = (cy ?? r.top + r.height / 2) - (r.top + r.height / 2)
      const k = s / cur.s
      return bound(s, px - (px - cur.x) * k, py - (py - cur.y) * k)
    })
  }, [bound])

  const go = useCallback((d) => {
    const next = Math.min(n, Math.max(0, leaf + d))
    if (next === leaf) return
    setZ({ s: 1, x: 0, y: 0 })
    setTurning(d > 0 ? leaf : next)
    setLeaf(next)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setTurning(null), 900)
  }, [leaf, n])
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    const k = (e) => {
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
      if (e.key === '+' || e.key === '=') zoomTo(z.s * 1.5)
      if (e.key === '-') zoomTo(z.s / 1.5)
      if (e.key === '0') setZ({ s: 1, x: 0, y: 0 })
      if (e.key === 'Escape') { if (z.s > 1) setZ({ s: 1, x: 0, y: 0 }); else onClose() }
    }
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [go, onClose, zoomTo, z.s])

  // molette : zoom sous le curseur
  useEffect(() => {
    const el = area.current
    if (!el) return
    const wheel = (e) => { e.preventDefault(); zoomTo((s) => s * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX, e.clientY) }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [zoomTo, w])

  // pointeurs : clic = tourner, glisser = tourner ou deplacer (si zoome), pincer = zoom
  const ptrs = useRef(new Map())
  const gest = useRef(null)
  const onDown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const pts = [...ptrs.current.values()]
    if (pts.length === 2) {
      gest.current = { pinch: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), s: z.s, moved: true }
    } else {
      gest.current = { x: e.clientX, y: e.clientY, zx: z.x, zy: z.y, moved: false }
    }
  }
  const onMove = (e) => {
    if (!ptrs.current.has(e.pointerId) || !gest.current) return
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const g = gest.current
    const pts = [...ptrs.current.values()]
    if (g.pinch && pts.length === 2) {
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
      zoomTo(g.s * (d / g.pinch), (pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2)
      return
    }
    const dx = e.clientX - g.x
    const dy = e.clientY - g.y
    if (Math.hypot(dx, dy) > 6) g.moved = true
    if (z.s > 1 && g.moved) {
      setDragging(true)
      setZ(bound(z.s, g.zx + dx, g.zy + dy))
    }
  }
  const onUp = (e) => {
    ptrs.current.delete(e.pointerId)
    const g = gest.current
    if (ptrs.current.size > 0 || !g) return
    gest.current = null
    setDragging(false)
    if (g.pinch || z.s > 1) return
    const dx = e.clientX - g.x
    if (g.moved && Math.abs(dx) > 40) return go(dx < 0 ? 1 : -1)
    if (!g.moved) {
      const r = area.current.getBoundingClientRect()
      go(e.clientX > r.left + r.width / 2 ? 1 : -1)
    }
  }
  const onDouble = (e) => {
    if (z.s > 1) setZ({ s: 1, x: 0, y: 0 })
    else zoomTo(2.5, e.clientX, e.clientY)
  }

  const shift = leaf === 0 ? -w / 2 : leaf === n ? w / 2 : 0
  const label = leaf === 0 ? 'Couverture' : leaf === n ? 'Fin du numéro' : `Pages ${2 * leaf}-${Math.min(2 * leaf + 1, pages.length)} sur ${pages.length}`
  const zoomed = z.s > 1

  return (
    <div className="reader-sheet mag-sheet" role="dialog" aria-label={pub.title}>
      <div className="reader-top">
        <button className="r-btn" onClick={onClose}><ArrowLeft size={20} /> Fermer</button>
        <div className="mag-title"><span className="kind-pill mag"><BookOpenText size={13} weight="bold" /> Magazine</span><strong>{pub.title}</strong></div>
        <div className="reader-tools">
          <span className="mag-count">{label}</span>
          <div className="zoom-ctl" role="group" aria-label="Zoom">
            <button onClick={() => zoomTo(z.s / 1.5)} disabled={!zoomed} aria-label="Dézoomer"><MagnifyingGlassMinus size={20} /></button>
            <button className="zoom-val" onClick={() => setZ({ s: 1, x: 0, y: 0 })} title="Taille normale">{Math.round(z.s * 100)} %</button>
            <button onClick={() => zoomTo(z.s * 1.5)} disabled={z.s >= ZMAX} aria-label="Zoomer"><MagnifyingGlassPlus size={20} /></button>
          </div>
          {preview ? <span className="tag wait">Aperçu, non publié</span> : (
            <>
              <Reactions p={pub} onReact={onReact} down />
              <FavBtn p={pub} onFav={onFav} />
            </>
          )}
        </div>
      </div>
      {!pages.length ? <Empty icon={BookOpenText} title="Pas encore de pages" text="Ce numéro est en cours de montage." /> : (
        <>
          <div className={`book-area${zoomed ? ' zoomed' : ''}${dragging ? ' dragging' : ''}`} ref={area}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={onDouble}>
            {w > 0 && (
              <div className="book-zoom" style={{ transform: `translate(${z.x}px, ${z.y}px) scale(${z.s})` }}>
                <div className="book" style={{ width: w * 2, height: h, transform: `translateX(${shift}px)` }}>
                  {sheets.map(([front, back], k) => {
                    const flipped = k < leaf
                    const zi = turning === k ? n + 5 : flipped ? k + 1 : n - k
                    return (
                      <div key={k} className={`sheet${flipped ? ' flipped' : ''}`} style={{ zIndex: zi }}>
                        <Face src={front} alt={k === 0 ? 'Couverture' : `Page ${2 * k + 1}`} side="recto" />
                        <Face src={back} alt={`Page ${2 * k + 2}`} side="verso" />
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
          <p className="book-hint">
            {zoomed
              ? 'Glisse pour te déplacer · double-clic ou Échap pour revenir'
              : leaf === 0 ? 'Touche la couverture pour ouvrir · double-clic ou molette pour zoomer' : 'Touche un côté ou glisse pour tourner les pages · double-clic ou molette pour zoomer'}
          </p>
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
      {list === null && <div className="infl-tiles">{[0, 1, 2, 3].map((i) => <div key={i} className="infl-tile skeleton" />)}</div>}
      {list?.length === 0 && <p className="col-empty">Aucun influenceur en vedette pour le moment.</p>}
      {list?.length > 0 && (
        <div className="infl-tiles">
          {list.map((i, k) => (
            <button key={i.id} className={`infl-tile${k < 3 ? ` rank rank-${k + 1}` : ''}`} onClick={() => onPick(i)} title={i.bio || i.name}>
              <span className="infl-photo" style={i.avatar_url ? { backgroundImage: `url(${i.avatar_url})` } : undefined}>{!i.avatar_url && i.name.charAt(0)}</span>
              {k < 3 && <span className="infl-shine" />}
              {k < 3 && <span className="infl-medal" aria-label={['1er', '2e', '3e'][k]}>{k === 0 ? <Crown size={18} weight="fill" /> : k + 1}</span>}
              <span className="infl-tile-txt">
                <strong>{i.name}</strong>
                <small>{nf(i.followers)} abonnés</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

const AD_MS = 5000

function Sponsored({ ads }) {
  const [i, setI] = useState(0)
  const [pause, setPause] = useState(false)
  const n = ads?.length ?? 0
  const cur = n ? i % n : 0
  useEffect(() => {
    if (n < 2 || pause) return
    const t = setTimeout(() => setI((x) => (x + 1) % n), AD_MS)
    return () => clearTimeout(t)
  }, [cur, n, pause])
  return (
    <section className="spons">
      <h2 className="sponsor-title">Sponsorisé</h2>
      {ads === null && <div className="spx-box skeleton" style={{ height: 220 }} />}
      {n === 0 && ads && <p className="col-empty">Ton entreprise ici ? Contacte Lifeinvader pour réserver un encart.</p>}
      {n > 0 && (
        <div className="spx-carousel" onMouseEnter={() => setPause(true)} onMouseLeave={() => setPause(false)}>
          <div className="spx-stage">
            {ads.map((a, k) => (
              <div key={a.id} className={`spx-box spx-slide${k === cur ? ' on' : ''}`} aria-hidden={k !== cur}>
                <strong className="spx-brand">{a.brand}</strong>
                {a.image_url && <img src={a.image_url} alt={`Publicité ${a.brand}`} loading="lazy" draggable={false} />}
                {a.caption && <p>{a.caption}</p>}
                {a.stalkers > 0 && <small>{nf(a.stalkers)} abonnés à {a.brand}</small>}
              </div>
            ))}
          </div>
          {n > 1 && (
            <div className="spx-dots">
              {ads.map((a, k) => (
                <button key={a.id} className={k === cur ? 'on' : ''} onClick={() => setI(k)} aria-label={`Publicité ${k + 1}`}>
                  {k === cur && <i key={`${cur}-${pause}`} style={{ animationDuration: `${AD_MS}ms`, animationPlayState: pause ? 'paused' : 'running' }} />}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function Feed({ feed, q, saved, isNew, onOpen, onFav, onReact }) {
  const items = useMemo(() => feed && feed.filter((p) => (!saved || p.fav) &&
    (!q || `${p.title} ${p.summary} ${universeOf(p.universe)?.label ?? ''}`.toLowerCase().includes(q.toLowerCase()))), [feed, saved, q])
  return (
    <div className="feed-col">
      {!feed && <div className="poster-list">{[0, 1, 2, 3].map((i) => <div key={i} className="poster-sk skeleton" />)}</div>}
      {items && !items.length && (q
        ? <Empty icon={MagnifyingGlass} title="Aucun résultat" text={`Rien ne correspond à « ${q} ».`} />
        : saved
          ? <Empty icon={BookmarkSimple} title="Aucun favori" text="Touche le marque-page sur un magazine pour le retrouver ici." />
          : <Empty icon={Sparkle} title="Aucun magazine pour l'instant" text="La rédaction prépare le prochain numéro. Tu seras le premier à le lire ici." />)}
      <div className="poster-list">
        {items?.map((p) => <Card key={p.id} p={p} isNew={isNew(p)} onOpen={onOpen} onFav={onFav} onReact={onReact} />)}
      </div>
    </div>
  )
}

/* ---------- Li Magazine : univers facon chaine VOD ---------- */
function UniverseTile({ u, mags, onPick, i }) {
  const covers = mags.slice(0, 3).map((p) => p.cover_url || p.preview?.[0]).filter(Boolean)
  return (
    <button className={`univ-tile${i < 2 ? ' big' : ''}`} style={{ '--c': u.color, '--d': `${i * 70}ms` }} onClick={() => onPick(u.key)}>
      <span className="univ-glow" />
      <span className="univ-covers">{covers.map((c, k) => <img key={k} src={c} alt="" loading="lazy" draggable={false} style={{ '--k': k }} />)}</span>
      <img className="univ-icon" src={u.icon} alt={u.label} draggable={false} />
      <span className="univ-txt">
        <strong>{u.label}</strong>
        <small>{u.tagline}</small>
        <em>{mags.length ? `${mags.length} magazine${mags.length > 1 ? 's' : ''}` : 'Bientôt'}</em>
      </span>
    </button>
  )
}

function Magazines({ feed, q, setQ, uni, setUni, locked, prices, onSubscribe, ...cardProps }) {
  const u = universeOf(uni)
  const by = useMemo(() => Object.fromEntries(UNIVERSES.map((x) => [x.key, (feed ?? []).filter((p) => p.universe === x.key)])), [feed])
  // Sans bouquet Life Magazine : bandeau d'abonnement et magazines offerts
  if (locked) {
    const free = (feed ?? []).filter((p) => p.free)
    return (
      <div className="mags-col">
        <MagPromo prices={prices} onSubscribe={onSubscribe} />
        {free.length > 0 && (
          <>
            <h3 className="lk-h"><Gift size={20} weight="fill" /> Tes magazines offerts</h3>
            <div className="poster-list">{free.map((p) => <Card key={p.id} p={p} isNew={cardProps.isNew(p)} onOpen={cardProps.onOpen} onFav={cardProps.onFav} onReact={cardProps.onReact} />)}</div>
          </>
        )}
      </div>
    )
  }
  return (
    <div className="mags-col">
      {q ? (
        <Feed feed={u ? by[u.key] : feed} q={q} {...cardProps} />
      ) : u ? (
        <>
          <header className="univ-head" style={{ '--c': u.color }}>
            <button className="univ-back" onClick={() => setUni(null)} aria-label="Tous les univers"><ArrowLeft size={20} weight="bold" /></button>
            <img src={u.icon} alt="" draggable={false} />
            <div><h2>{u.label}</h2><p>{u.tagline}</p></div>
          </header>
          {feed && !by[u.key].length
            ? <Empty icon={Sparkle} title="Pas encore de magazine ici" text={`Le premier numéro ${u.label} arrive bientôt.`} />
            : <Feed feed={by[u.key]} q="" {...cardProps} />}
        </>
      ) : (
        <div className="univ-grid">
          {UNIVERSES.map((x, i) => <UniverseTile key={x.key} u={x} i={i} mags={by[x.key]} onPick={setUni} />)}
        </div>
      )}
    </div>
  )
}

function Home({ side, onPickInfl, children, ...feedProps }) {
  return (
    <div className="home">
      <aside className="home-left"><Featured list={side.influencers} onPick={onPickInfl} /></aside>
      {children || <Feed {...feedProps} />}
      <aside className="home-side"><Sponsored ads={side.ads} /></aside>
    </div>
  )
}

function Profile({ token, user, onUser, toast }) {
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
        <h3>Mes bouquets</h3>
        <MyBouquets user={user} token={token} onUser={onUser} toast={toast} />
        <div className="p-sub-facts">
          <div><CalendarCheck size={20} /><small>Membre depuis</small><strong>{user.created_at ? fmtDate(user.created_at) : '-'}</strong></div>
          <div><Receipt size={20} /><small>Bouquets actifs</small><strong>{user.subs?.length ?? 0}</strong></div>
          <div><Receipt size={20} /><small>Total payé</small><strong>{money(totalPaid)}</strong></div>
        </div>
        <h3>Historique des paiements</h3>
        {pays === null && <div className="pay-row skeleton" style={{ height: 52 }} />}
        {pays?.length === 0 && <p className="col-empty">Aucun paiement enregistré.</p>}
        <div className="pays">
          {pays?.map((p) => (
            <div key={p.id} className="pay-row">
              <span className="pay-ico"><Receipt size={18} /></span>
              <div><strong>{p.bouquet ? `${bouquetOf(p.bouquet)?.label ?? p.bouquet} · ${periodOf(p.period)?.label ?? `${p.months} mois`}` : `${p.weeks} semaine${p.weeks > 1 ? 's' : ''}`}</strong><small>{fmtLong(p.created_at)}{p.by ? `, ${p.gift ? 'offert' : 'encaissé'} par ${p.by}` : ''}</small></div>
              <b>{p.gift ? 'Offert' : money(p.amount)}</b>
            </div>
          ))}
        </div>
      </section>

      <div className="p-col">
        <form className="p-card form" onSubmit={saveProfile}>
          <h3>Mon compte</h3>
          <div className="p-id"><Avatar user={{ ...user, avatar_url: f.avatar, display_name: f.display }} size={64} /><div><strong>{f.display || user.username}</strong><small>@{user.username}</small></div></div>
          <label>Photo de profil</label>
          <ImageDrop value={f.avatar} onChange={(v) => setF((s) => ({ ...s, avatar: v }))} crop={{ aspect: 1, round: true, title: 'Photo de profil' }} />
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

/* ---------- Accueil : nouveautes ---------- */
// Annonces faites dans la compta + chaque magazine publie, ajoute automatiquement
function buildNews(ann, feed, ltv) {
  const mags = (feed ?? []).map((p) => ({
    key: `m${p.id}`, auto: true, title: p.title, body: p.summary, image_url: p.cover_url || p.preview?.[0],
    button_kind: 'magazine', button_target: String(p.id), button_label: p.locked ? 'Débloquer avec Life Magazine' : 'Lire le magazine',
    created_at: p.published_at, category: universeOf(p.universe)?.label, category_color: universeOf(p.universe)?.color, pub: p,
  }))
  const vids = (ltv ?? []).filter((v) => v.episodes?.length).map((v) => ({
    key: `v${v.id}`, auto: 'video', title: v.title, body: v.description, image_url: v.cover_url || ytThumb(v.episodes[0].youtube),
    button_kind: 'video', button_target: String(v.id), button_label: v.locked ? 'Débloquer avec Life TV+' : 'Regarder', created_at: v.created_at,
    category: ltvCat(v.category)?.label, category_color: ltvCat(v.category)?.color, series: v,
  }))
  const own = (ann ?? []).map((a) => ({ ...a, key: `a${a.id}` }))
  return [...own, ...mags, ...vids].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || new Date(b.created_at) - new Date(a.created_at))
}

const BTN_ICON = { video: Play, magazine: BookOpenText, link: ArrowSquareOut, tab: ArrowRight }

function NewsBtn({ n, onAction, big }) {
  if (!n.button_kind || n.button_kind === 'none') return null
  const Ico = BTN_ICON[n.button_kind] || ArrowRight
  return (
    <button className={`news-btn${big ? ' big' : ''}`} onClick={(e) => { e.stopPropagation(); onAction(n) }}>
      {n.button_label || 'Voir'} <Ico size={big ? 20 : 17} weight="bold" />
    </button>
  )
}

function NewsTag({ n }) {
  if (n.pinned) return <span className="news-tag t-pin"><PushPin size={13} weight="fill" /> À la une</span>
  if (n.auto === 'video') return <span className="news-tag t-mag"><FilmSlate size={13} weight="fill" /> Nouvelle vidéo</span>
  if (n.auto) return <span className="news-tag t-mag"><BookOpenText size={13} weight="fill" /> Nouveau magazine</span>
  return <span className="news-tag"><Megaphone size={13} weight="fill" /> Annonce</span>
}

function NewsMedia({ src, mag }) {
  return (
    <div className={`news-media${mag ? ' mag' : ''}`}>
      {src ? <>
        <span className="news-media-bg" style={{ backgroundImage: `url(${src})` }} />
        <img src={src} alt="" loading="lazy" draggable={false} />
      </> : <span className="news-media-ph"><Megaphone size={40} weight="duotone" /></span>}
    </div>
  )
}

// Inclinaison 3D qui suit la souris + reflet metallique
function tiltMove(e) {
  const el = e.currentTarget
  const r = el.getBoundingClientRect()
  const x = (e.clientX - r.left) / r.width
  const y = (e.clientY - r.top) / r.height
  const max = el.classList.contains('news-hero') ? 5 : 8
  el.style.setProperty('--rx', `${((0.5 - y) * max).toFixed(2)}deg`)
  el.style.setProperty('--ry', `${((x - 0.5) * max).toFixed(2)}deg`)
  el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`)
  el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`)
}
function tiltLeave(e) {
  for (const k of ['--rx', '--ry', '--mx', '--my']) e.currentTarget.style.removeProperty(k)
}

function News({ items, q, onAction }) {
  const list = useMemo(() => {
    if (!items) return null
    const t = q.trim().toLowerCase()
    return t ? items.filter((n) => `${n.title} ${n.body || ''}`.toLowerCase().includes(t)) : items
  }, [items, q])
  if (!list) return <div className="news"><div className="news-hero sk" /><div className="news-grid">{[0, 1, 2, 3].map((i) => <div key={i} className="news-card sk" />)}</div></div>
  if (!list.length) return <Empty icon={Megaphone} title={q ? 'Aucun résultat' : 'Pas encore de nouveautés'} text={q ? 'Essaie un autre mot.' : 'Les prochaines sorties Lifeinvader apparaîtront ici.'} />
  const [hero, ...rest] = list
  return (
    <div className="news">
      <article className="news-hero metal" onMouseMove={tiltMove} onMouseLeave={tiltLeave} onClick={() => hero.button_kind !== 'none' && onAction(hero)}>
        <NewsMedia src={hero.image_url} mag={hero.auto === true} />
        <div className="news-hero-txt">
          <div className="news-meta"><NewsTag n={hero} />{hero.category && <span className="poster-uni" style={{ '--c': hero.category_color }}>{hero.category}</span>}<span>{fmtDate(hero.created_at)}</span></div>
          <h2>{hero.title}</h2>
          {hero.body && <p>{hero.body}</p>}
          <NewsBtn n={hero} onAction={onAction} big />
        </div>
      </article>
      {rest.length > 0 && <>
        <h3 className="news-sub"><Sparkle size={18} weight="fill" /> Toutes les nouveautés</h3>
        <div className="news-grid">
          {rest.map((n) => (
            <article key={n.key} className="news-card metal" onMouseMove={tiltMove} onMouseLeave={tiltLeave} onClick={() => n.button_kind !== 'none' && onAction(n)}>
              <NewsMedia src={n.image_url} mag={n.auto === true} />
              <div className="news-card-txt">
                <div className="news-meta"><NewsTag n={n} />{n.category && <span className="poster-uni" style={{ '--c': n.category_color }}>{n.category}</span>}<span>{fmtDate(n.created_at)}</span></div>
                <h4>{n.title}</h4>
                {n.body && <p>{n.body}</p>}
                <NewsBtn n={n} onAction={onAction} />
              </div>
            </article>
          ))}
        </div>
      </>}
    </div>
  )
}

// Icones du pack (PNG transparents dans public/brand), icone simple si le fichier manque
function NavIcon({ name, Fallback, on }) {
  const [ko, setKo] = useState(false)
  if (ko) return <Fallback size={26} weight={on ? 'fill' : 'regular'} />
  return <img className="nav-png" src={`/brand/nav-${name}.png`} alt="" draggable={false} onError={() => setKo(true)} />
}

/* ---------- Application ---------- */
const TABS = [
  { key: 'news', label: 'Accueil', icon: House, png: 'accueil', title: (u) => `Bonjour ${u.display_name || u.username}` },
  { key: 'home', label: 'Magazines', icon: BookOpenText, brand: '/brand/li-magazine.png', title: () => 'Life Magazine' },
  { key: 'ltv', label: 'LTV+', icon: BookOpenText, brand: '/brand/li-ltv.png', title: () => 'LTV+' },
  { key: 'saved', label: 'Favoris', icon: BookmarkSimple, png: 'favoris', title: () => 'Mes favoris' },
  { key: 'contacts', label: 'Life Contacts', icon: UserCircle, brand: '/brand/li-contacts.png', title: () => 'Life Contacts' },
  { key: 'profile', label: 'Profil', icon: UserCircle, png: 'profil', title: () => 'Mon profil' },
]

export default function TabletApp({ token, user, onUser, onLogout, onExpired }) {
  const [tab, setTab] = useState('news')
  const [ann, setAnn] = useState(null)
  const [ltv, setLtv] = useState(null)
  const [video, setVideo] = useState(null)
  const [upsell, setUpsell] = useState(null)
  const userRef = useRef(user)
  userRef.current = user
  const [uni, setUni] = useState(null)
  const [feed, setFeed] = useState(null)
  const [side, setSide] = useState({ ads: null, influencers: null })
  const [open, setOpen] = useState(null)
  const [q, setQ] = useState('')
  const [infl, setInfl] = useState(null)
  const [msg, setMsg] = useState(null)
  const [spin, setSpin] = useState(false)
  const [unread, setUnread] = useState(0)
  const tabRef = useRef(tab)
  tabRef.current = tab
  const [readIds, setReadIds] = useState(() => new Set(JSON.parse(localStorage.getItem(READ_KEY) || '[]')))

  const toast = useCallback((text, bad) => {
    setMsg({ text, bad, id: Date.now() })
    setTimeout(() => setMsg((m) => (m && Date.now() - m.id > 2400 ? null : m)), 2600)
  }, [])

  // silent : actualisation automatique en fond (pas d'animation, on ne change que ce qui a bouge)
  const load = useCallback(async (silent) => {
    if (!silent) setSpin(true)
    const keep = (set, next) => set((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
    const [f, s] = await Promise.all([
      supabase.rpc('pub_feed', { p_token: token }),
      supabase.rpc('pub_sidebar', { p_token: token }),
    ])
    supabase.rpc('pub_announcements', { p_token: token }).then(({ data, error }) => { if (!error || !silent) keep(setAnn, data ?? []) })
    supabase.rpc('pub_ltv', { p_token: token }).then(({ data, error }) => { if (!error || !silent) keep(setLtv, (data ?? []).filter((v) => v.episodes?.length)) })
    if (tabRef.current !== 'contacts') supabase.rpc('pub_contacts', { p_token: token }).then(({ data, error }) => { if (!error) setUnread(data?.unread || 0) })
    supabase.rpc('pub_me', { p_token: token }).then(({ data }) => { if (data && JSON.stringify(data) !== JSON.stringify(userRef.current)) onUser(data) })
    setSpin(false)
    if (f.error) {
      if (!silent || /session|abonnement|suspendu/.test(f.error.message)) onExpired()
      return
    }
    keep(setFeed, (f.data ?? []).filter((p) => p.kind === 'magazine'))
    if (!s.error) keep(setSide, s.data ?? { ads: [], influencers: [] })
  }, [token, onExpired, onUser])
  useEffect(() => { load() }, [load])

  // Actualisation automatique : toutes les 20 s, et des qu'on revient sur l'onglet
  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') load(true) }
    const id = setInterval(tick, 20000)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('focus', tick)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); window.removeEventListener('focus', tick) }
  }, [load])

  // Nouvelle version du site en ligne : rechargement automatique quand rien n'est ouvert
  useEffect(() => {
    const mine = document.querySelector('script[type="module"][src*="/assets/"]')?.getAttribute('src')
    if (!mine) return
    const check = async () => {
      try {
        const html = await (await fetch('/', { cache: 'no-store' })).text()
        const live = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1]
        const busy = document.querySelector('.ltv-player, .reader-sheet, .overlay, .modal, .ck-zoom, .ck-chip, input:focus, textarea:focus')
        if (live && live !== mine && !busy) window.location.reload()
      } catch { /* hors ligne : on reessaie plus tard */ }
    }
    const id = setInterval(check, 60000)
    return () => clearInterval(id)
  }, [])

  const isNew = useCallback((p) => !readIds.has(p.id) && Date.now() - new Date(p.published_at).getTime() < 7 * 86400000, [readIds])

  async function openPub(p) {
    if (p.locked) return setUpsell('mag')
    const { data, error } = await supabase.rpc('pub_read', { p_token: token, p_id: p.id })
    if (error?.message === 'bouquet_requis') return setUpsell('mag')
    if (error) return toast('Impossible d’ouvrir cette publication.', true)
    setOpen({ ...data, fav: p.fav, reactions: p.reactions, my_reaction: p.my_reaction })
    const n = new Set(readIds); n.add(p.id)
    setReadIds(n)
    localStorage.setItem(READ_KEY, JSON.stringify([...n].slice(-300)))
  }

  // reaction : mise a jour immediate a l'ecran, puis confirmation du serveur
  async function react(p, k) {
    const apply = (x) => {
      if (!x || x.id !== p.id) return x
      const c = { ...(x.reactions || {}) }
      if (x.my_reaction) c[x.my_reaction] = Math.max(0, (c[x.my_reaction] || 1) - 1)
      const mine = x.my_reaction === k ? null : k
      if (mine) c[mine] = (c[mine] || 0) + 1
      return { ...x, reactions: c, my_reaction: mine }
    }
    setFeed((f) => f?.map(apply))
    setOpen(apply)
    const { data, error } = await supabase.rpc('pub_react', { p_token: token, p_id: p.id, p_emoji: k })
    if (error) { toast('Réaction impossible pour le moment.', true); return load() }
    const fix = (x) => (x && x.id === p.id ? { ...x, ...data } : x)
    setFeed((f) => f?.map(fix))
    setOpen(fix)
  }

  async function toggleFav(p) {
    const { data, error } = await supabase.rpc('pub_fav_toggle', { p_token: token, p_id: p.id })
    if (error) return toast('Action impossible pour le moment.', true)
    setFeed((f) => f?.map((x) => (x.id === p.id ? { ...x, fav: data } : x)))
    setOpen((o) => (o && o.id === p.id ? { ...o, fav: data } : o))
    toast(data ? 'Ajouté à tes favoris' : 'Retiré de tes favoris')
  }

  const news = useMemo(() => (feed && ann ? buildNews(ann, feed, ltv) : null), [feed, ann, ltv])
  function newsAction(n) {
    if (n.button_kind === 'video') return n.series.locked ? setUpsell('tv') : setVideo({ s: n.series, i: 0 })
    if (n.button_kind === 'magazine') {
      const p = n.pub || feed?.find((x) => String(x.id) === String(n.button_target))
      if (!p) return toast('Ce magazine n’est pas encore disponible.', true)
      return openPub(p)
    }
    if (n.button_kind === 'link') return window.open(/^https?:\/\//.test(n.button_target) ? n.button_target : `https://${n.button_target}`, '_blank', 'noopener')
    if (n.button_kind === 'tab' && TABS.some((t) => t.key === n.button_target)) { setTab(n.button_target); setQ('') }
  }

  const current = TABS.find((t) => t.key === tab)
  // access absent tant que bouquets.sql n'est pas installe : rien n'est verrouille
  const noMag = !!user.access && !user.access.mag
  const noTv = !!user.access && !user.access.tv
  const goSubscribe = useCallback(() => { setUpsell(null); setTab('profile'); setQ('') }, [])
  const close = useCallback(() => setOpen(null), [])

  return (
    <div className="tab-app">
      <nav className="rail" aria-label="Navigation">
        <button className="rail-logo" onClick={() => setTab('news')} aria-label="Lifeinvader"><img src="/brand/li-logo.png" alt="Lifeinvader" draggable={false} /></button>
        <div className="rail-items">
          {TABS.map(({ key, label, icon: Ico, png, brand }) => (
            <button key={key} className={`rail-btn${tab === key ? ' on' : ''}${brand ? ' brand' : ''}${png ? ' pack' : ''}`} onClick={() => { setTab(key); setQ(''); if (key === 'home') setUni(null) }} aria-current={tab === key ? 'page' : undefined} aria-label={label}>
              {brand
                ? <img src={brand} alt={label} draggable={false} />
                : <><NavIcon name={png} Fallback={Ico} on={tab === key} /><span>{label}</span></>}
              {key === 'saved' && feed?.some((p) => p.fav) && <i className="rail-count">{feed.filter((p) => p.fav).length}</i>}
              {key === 'contacts' && unread > 0 && tab !== 'contacts' && <i className="rail-count">{unread}</i>}
            </button>
          ))}
        </div>
        <button className="rail-btn out pack" onClick={onLogout} aria-label="Quitter"><NavIcon name="quitter" Fallback={SignOut} /><span>Quitter</span></button>
      </nav>

      <div className="stage">
        <header className="app-top">
          <div className="app-title">
            <span className="li-flat small"><b>Life</b>invader</span>
            <h1>{current.title(user)}</h1>
          </div>
          {tab !== 'profile' && tab !== 'home' && tab !== 'ltv' && tab !== 'contacts' && (
            <div className="app-search">
              <MagnifyingGlass size={18} />
              <input placeholder={tab === 'news' ? 'Rechercher une nouveauté' : 'Rechercher un magazine'} value={q} onChange={(e) => setQ(e.target.value)} />
              {q && <button onClick={() => setQ('')} aria-label="Effacer"><X size={16} /></button>}
            </div>
          )}
          <div className="app-actions">
            <button className={`r-btn icon${spin ? ' spin' : ''}`} onClick={() => load()} aria-label="Actualiser"><ArrowsClockwise size={20} /></button>
            <button className="me-btn" onClick={() => setTab('profile')} aria-label="Mon profil">
              <Avatar user={user} size={42} />
              <span><strong>{user.display_name || user.username}</strong><small>{user.subs?.length ? 'Abonné' : 'Sans abonnement'}</small></span>
            </button>
          </div>
        </header>

        <main className="app-body">
          {tab === 'news' && <Home side={side} onPickInfl={setInfl}><News items={news} q={q} onAction={newsAction} /></Home>}
          {tab === 'home' && <Home side={side} onPickInfl={setInfl}><Magazines feed={feed} q={q} setQ={setQ} uni={uni} setUni={setUni} locked={noMag} prices={user.prices} onSubscribe={goSubscribe} isNew={isNew} onOpen={openPub} onFav={toggleFav} onReact={react} /></Home>}
          {tab === 'ltv' && (noTv ? <TvPromo list={ltv} prices={user.prices} onSubscribe={goSubscribe} /> : <LtvPlus list={ltv} onLocked={() => setUpsell('tv')} />)}
          {tab === 'saved' && <div className="saved-wrap"><Feed saved feed={feed} q={q} isNew={isNew} onOpen={openPub} onFav={toggleFav} onReact={react} /></div>}
          {tab === 'contacts' && <Contacts token={token} user={user} onUnread={setUnread} />}
          {tab === 'profile' && <Profile token={token} user={user} onUser={onUser} toast={toast} />}
        </main>
      </div>

      {upsell && <Upsell bouquet={upsell} user={user} token={token} onUser={onUser} onClose={() => setUpsell(null)} />}
      {video && <LtvPlayer s={video.s} index={video.i} onIndex={(i) => setVideo((v) => ({ ...v, i }))} onClose={() => setVideo(null)} />}
      {open?.kind === 'magazine' && <MagazineReader pub={open} onClose={close} onFav={toggleFav} onReact={react} />}

      {infl && (
        <Modal title="Influenceur" onClose={() => setInfl(null)}>
          <div className="infl-sheet">
            <span className="story-ring big"><span className="story-av" style={infl.avatar_url ? { backgroundImage: `url(${infl.avatar_url})` } : undefined}>{!infl.avatar_url && infl.name.charAt(0)}</span></span>
            <h2>{infl.name}</h2>
            {infl.handle && <small>@{infl.handle}</small>}
            <p className="infl-count"><b>{nf(infl.followers)}</b> abonnés</p>
            {infl.bio && <p>{infl.bio}</p>}
          </div>
        </Modal>
      )}

      {msg && <div key={msg.id} className={`toast${msg.bad ? ' bad' : ''}`} role="status">{msg.bad ? <X size={16} weight="bold" /> : <Check size={16} weight="bold" />} {msg.text}</div>}
    </div>
  )
}
