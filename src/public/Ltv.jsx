import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Play, CaretDown, CaretLeft, CaretRight, SpeakerHigh, SpeakerSlash, X, FilmSlate, SkipBack, SkipForward, Broadcast, Check } from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'
import { LTV_CATS, ltvCat, ytEmbed, ytThumb, ytCommand } from '../lib/ltv'

const cover = (s, hq) => s.cover_url || ytThumb(s.episodes?.[0]?.youtube, hq)
const epCount = (s) => `${s.episodes.length} épisode${s.episodes.length > 1 ? 's' : ''}`

/* Video muette en fond : n'apparait qu'une fois chargee, pour cacher le chargement YouTube */
function Teaser({ id, delay = 900, onFrame }) {
  const [on, setOn] = useState(false)
  const [ready, setReady] = useState(false)
  const ref = useRef(null)
  useEffect(() => { setReady(false); const t = setTimeout(() => setOn(true), delay); return () => { clearTimeout(t); setOn(false) } }, [id, delay])
  if (!id || !on) return null
  return (
    <iframe ref={(el) => { ref.current = el; onFrame?.(el) }} className={`ltv-teaser${ready ? ' ready' : ''}`} src={ytEmbed(id, { mute: true, controls: false, loop: true })}
      title="Aperçu" allow="autoplay; encrypted-media" tabIndex={-1} onLoad={() => setTimeout(() => setReady(true), 1200)} />
  )
}

/* Liste deroulante des episodes */
function Episodes({ s, onPick, up }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  useEffect(() => {
    if (!open) return
    const out = (e) => { if (!box.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', out)
    return () => document.removeEventListener('pointerdown', out)
  }, [open])
  return (
    <div className="ltv-eps" ref={box} onClick={(e) => e.stopPropagation()}>
      <button className={`ltv-btn ghost${open ? ' on' : ''}`} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        Épisodes <CaretDown size={16} weight="bold" />
      </button>
      {open && (
        <ol className={`ltv-eps-list${up ? ' up' : ''}`}>
          {s.episodes.map((e, i) => (
            <li key={i}>
              <button onClick={() => { setOpen(false); onPick(i) }}>
                <span className="ltv-eps-n">{i + 1}</span>
                <span className="ltv-eps-img" style={{ backgroundImage: `url(${ytThumb(e.youtube)})` }}><Play size={14} weight="fill" /></span>
                <span className="ltv-eps-t">{e.title}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

/* Grande video en vedette */
function Hero({ s, onPlay }) {
  const [muted, setMuted] = useState(true)
  const frame = useRef(null)
  const cat = ltvCat(s.category)
  const toggle = (e) => {
    e.stopPropagation()
    ytCommand(frame.current, muted ? 'unMute' : 'mute')
    if (muted) ytCommand(frame.current, 'setVolume', [60])
    setMuted(!muted)
  }
  return (
    <section className="ltv-hero">
      <div className="ltv-hero-media">
        <img src={cover(s, true)} onError={(e) => { e.currentTarget.src = cover(s) }} alt="" draggable={false} />
        <Teaser id={s.episodes[0]?.youtube} delay={700} onFrame={(el) => { frame.current = el }} />
      </div>
      <div className="ltv-hero-shade" />
      <div className="ltv-hero-txt">
        {cat && <img className="ltv-hero-cat" src={cat.logo} alt={cat.label} draggable={false} />}
        <h2>{s.title}</h2>
        {s.description && <p>{s.description}</p>}
        <div className="ltv-hero-actions">
          <button className="ltv-btn play" onClick={() => onPlay(s, 0)}><Play size={22} weight="fill" /> Lecture</button>
          {s.episodes.length > 1 && <Episodes s={s} up onPick={(i) => onPlay(s, i)} />}
          <span className="ltv-hero-meta">{epCount(s)}</span>
        </div>
      </div>
      <button className="ltv-mute" onClick={toggle} aria-label={muted ? 'Activer le son' : 'Couper le son'}>
        {muted ? <SpeakerSlash size={20} /> : <SpeakerHigh size={20} />}
      </button>
    </section>
  )
}

/* Apercu au survol : la case grandit, la video demarre, lecture ou choix de l'episode */
function Preview({ p, onPlay, onClose }) {
  const { s, rect } = p
  const w = Math.min(rect.width * 1.5, window.innerWidth - 32)
  const left = Math.max(16, Math.min(rect.left + rect.width / 2 - w / 2, window.innerWidth - w - 16))
  const h = (w * 9) / 16 + 170
  const top = Math.max(12, Math.min(rect.top + rect.height / 2 - (w * 9) / 16 / 2 - 10, window.innerHeight - h - 12))
  const up = top + h > window.innerHeight * 0.62
  const cat = ltvCat(s.category)
  return createPortal(
    <div className="ltv-pop" style={{ left, top, width: w, '--ox': `${rect.left + rect.width / 2 - left}px` }} onMouseLeave={onClose} onClick={() => onPlay(s, 0)}>
      <div className="ltv-pop-media">
        <img src={cover(s)} alt="" draggable={false} />
        <Teaser id={s.episodes[0]?.youtube} delay={250} />
      </div>
      <div className="ltv-pop-body">
        <div className="ltv-pop-actions">
          <button className="ltv-round play" onClick={(e) => { e.stopPropagation(); onPlay(s, 0) }} aria-label="Lecture"><Play size={20} weight="fill" /></button>
          {s.episodes.length > 1 && <Episodes s={s} up={up} onPick={(i) => onPlay(s, i)} />}
        </div>
        <strong>{s.title}</strong>
        <div className="ltv-pop-meta">{cat && <span style={{ '--c': cat.color }}>{cat.label}</span>}{epCount(s)}</div>
        {s.description && <p>{s.description}</p>}
      </div>
    </div>,
    document.body,
  )
}

/* Rangee horizontale d'une categorie */
function Row({ cat, list, onHover, onPlay }) {
  const track = useRef(null)
  const [edge, setEdge] = useState({ l: false, r: false })
  const measure = useCallback(() => {
    const t = track.current
    if (t) setEdge({ l: t.scrollLeft > 4, r: t.scrollLeft + t.clientWidth < t.scrollWidth - 4 })
  }, [])
  useEffect(() => { measure(); window.addEventListener('resize', measure); return () => window.removeEventListener('resize', measure) }, [measure, list])
  const slide = (d) => track.current?.scrollBy({ left: d * track.current.clientWidth * 0.85, behavior: 'smooth' })
  return (
    <section className="ltv-row">
      <h3 className="ltv-row-title"><img src={cat.logo} alt={cat.label} draggable={false} /></h3>
      <div className="ltv-row-wrap">
        {edge.l && <button className="ltv-arrow l" onClick={() => slide(-1)} aria-label="Précédent"><CaretLeft size={28} weight="bold" /></button>}
        <div className="ltv-track" ref={track} onScroll={measure}>
          {list.map((s) => <Tile key={s.id} s={s} onHover={onHover} onPlay={onPlay} />)}
        </div>
        {edge.r && <button className="ltv-arrow r" onClick={() => slide(1)} aria-label="Suivant"><CaretRight size={28} weight="bold" /></button>}
      </div>
    </section>
  )
}

function Tile({ s, onHover, onPlay }) {
  const timer = useRef(null)
  const enter = (e) => {
    const el = e.currentTarget
    clearTimeout(timer.current)
    timer.current = setTimeout(() => onHover({ s, rect: el.getBoundingClientRect() }), 420)
  }
  const leave = () => clearTimeout(timer.current)
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <button className="ltv-tile" onMouseEnter={enter} onMouseLeave={leave} onClick={() => onPlay(s, 0)}>
      <img src={cover(s)} alt="" loading="lazy" draggable={false} />
      <span className="ltv-tile-txt"><strong>{s.title}</strong><small>{epCount(s)}</small></span>
    </button>
  )
}

/* Lecteur plein ecran : lecteur YouTube complet (on peut passer les pubs s'il y en a) */
// Copie un texte, meme dans un navigateur sans acces au presse-papier moderne
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true } catch {
    const a = document.createElement('textarea')
    a.value = t
    a.style.cssText = 'position:fixed;opacity:0'
    document.body.appendChild(a)
    a.select()
    let ok = false
    try { ok = document.execCommand('copy') } catch { ok = false }
    a.remove()
    return ok
  }
}

export function Player({ s, index, onIndex, onClose }) {
  const ep = s.episodes[index]
  const [cast, setCast] = useState(null)
  async function lifeCast() {
    const ok = await copyText(`https://www.youtube.com/watch?v=${ep.youtube}`)
    setCast(ok ? 'ok' : 'ko')
    setTimeout(() => setCast(null), 2000)
  }
  useEffect(() => {
    const k = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return createPortal(
    <div className="ltv-player" role="dialog" aria-label={s.title}>
      <header className="ltv-player-top">
        <button className="ltv-round" onClick={onClose} aria-label="Fermer"><X size={20} weight="bold" /></button>
        <img className="ltv-player-logo" src="/brand/li-ltv.png" alt="LTV+" draggable={false} />
        <div><small>{s.title}</small><strong>{s.episodes.length > 1 ? `Épisode ${index + 1} · ` : ''}{ep.title}</strong></div>
        <button className={`ltv-cast${cast ? ` ${cast}` : ''}`} onClick={lifeCast} title="Copier le lien de la vidéo">
          {cast === 'ok' ? <Check size={18} weight="bold" /> : <Broadcast size={18} weight="bold" />}
          {cast === 'ok' ? 'Lien copié' : cast === 'ko' ? 'Copie impossible' : 'Life Cast'}
        </button>
        {s.episodes.length > 1 && (
          <div className="ltv-player-nav">
            <button className="ltv-round" onClick={() => onIndex(index - 1)} disabled={index === 0} aria-label="Épisode précédent"><SkipBack size={18} weight="fill" /></button>
            <button className="ltv-round" onClick={() => onIndex(index + 1)} disabled={index === s.episodes.length - 1} aria-label="Épisode suivant"><SkipForward size={18} weight="fill" /></button>
          </div>
        )}
      </header>
      <div className={`ltv-player-main${s.episodes.length > 1 ? ' with-list' : ''}`}>
        <div className="ltv-player-video">
          <iframe key={ep.youtube} src={ytEmbed(ep.youtube, { autoplay: true })} title={ep.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
        </div>
        {s.episodes.length > 1 && (
          <aside className="ltv-player-list">
            <strong>Épisodes</strong>
            {s.episodes.map((e, i) => (
              <button key={i} className={i === index ? 'on' : ''} onClick={() => onIndex(i)}>
                <span className="ltv-eps-img" style={{ backgroundImage: `url(${ytThumb(e.youtube)})` }}>{i === index ? <span className="eq"><i /><i /><i /></span> : <Play size={14} weight="fill" />}</span>
                <span><small>Épisode {i + 1}</small>{e.title}</span>
              </button>
            ))}
          </aside>
        )}
      </div>
    </div>,
    document.body,
  )
}

export default function LtvPlus({ token }) {
  const [list, setList] = useState(null)
  const [err, setErr] = useState(false)
  const [pop, setPop] = useState(null)
  const [play, setPlay] = useState(null)
  useEffect(() => {
    supabase.rpc('pub_ltv', { p_token: token }).then(({ data, error }) => { setErr(!!error); setList(error ? [] : (data ?? []).filter((s) => s.episodes?.length)) })
  }, [token])
  // l'apercu se ferme quand on fait defiler
  useEffect(() => {
    if (!pop) return
    const close = () => setPop(null)
    window.addEventListener('scroll', close, true)
    return () => window.removeEventListener('scroll', close, true)
  }, [pop])

  const hero = useMemo(() => list?.find((s) => s.featured) || list?.[0], [list])
  const open = (s, i) => { setPop(null); setPlay({ s, i }) }
  const closePlayer = useCallback(() => setPlay(null), [])

  if (!list) return <div className="ltv"><div className="ltv-hero sk skeleton" /></div>
  if (!list.length) {
    return (
      <div className="ltv">
        <div className="app-empty">
          <span className="app-empty-ico"><FilmSlate size={34} weight="duotone" /></span>
          <strong>LTV+ arrive bientôt</strong>
          <p>{err ? 'La plateforme vidéo est en préparation.' : 'Les premières séries arrivent très vite.'}</p>
        </div>
      </div>
    )
  }
  return (
    <div className="ltv">
      {hero && <Hero s={hero} onPlay={open} />}
      <div className="ltv-rows">
        {LTV_CATS.map((c) => {
          const rows = list.filter((s) => s.category === c.key)
          return rows.length ? <Row key={c.key} cat={c} list={rows} onHover={setPop} onPlay={open} /> : null
        })}
      </div>
      {pop && <Preview p={pop} onPlay={open} onClose={() => setPop(null)} />}
      {play && <Player s={play.s} index={play.i} onIndex={(i) => setPlay((p) => ({ ...p, i }))} onClose={closePlayer} />}
    </div>
  )
}
