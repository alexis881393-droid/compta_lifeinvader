import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, X, Crown, LockSimple, Sparkle, Newspaper, MusicNotes, Clock } from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'
import { money } from '../lib/perms'
import { BOUQUETS, bouquetOf, priceOf, totalOf, separateTotal } from '../lib/bouquets'

const PERKS = {
  mag: ['Tous les magazines Life en illimité', 'Life People, Life Auto, Life Tech, Life Style et Life Gaming', 'Chaque nouveau numéro dès sa sortie'],
  tv: ['Toutes les séries LTV Sport, LTV Cinéma, LTV+ et LTV Kids', 'Tous les épisodes en illimité', 'Les nouvelles vidéos dès leur sortie'],
  news: ['Toute l’information de New Santos', 'Les reportages et flashs Life News', 'Bientôt disponible'],
  music: ['Tout le catalogue musical Life', 'Les sorties des artistes de la ville', 'Bientôt disponible'],
  full: ['Life Magazine et Life TV+ en illimité', 'Life News et Life Music dès leur arrivée', 'Le meilleur prix pour tout débloquer'],
}

const fmtDay = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })

export function BouquetMark({ b, size = 44 }) {
  if (b.icon) return <img className="bq-mark" src={b.icon} alt="" style={{ height: size }} draggable={false} />
  const Ico = b.key === 'news' ? Newspaper : b.key === 'music' ? MusicNotes : Crown
  return <span className="bq-mark ico" style={{ '--c': b.color, width: size * 1.1, height: size }}><Ico size={size * 0.55} weight="fill" /></span>
}

/* Choix des bouquets (inscription et profil) */
export function BouquetPicker({ prices, value, onChange, subs = [] }) {
  const active = new Set(subs.map((s) => s.bouquet))
  const toggle = (k) => {
    if (value.includes(k)) return onChange(value.filter((x) => x !== k))
    if (k === 'full') return onChange(['full'])
    return onChange([...value.filter((x) => x !== 'full'), k])
  }
  const save = separateTotal(prices) - priceOf(prices, 'full')
  return (
    <div className="bq-pick">
      {BOUQUETS.map((b) => {
        const on = value.includes(b.key)
        const has = active.has(b.key) || active.has('full')
        return (
          <button key={b.key} type="button" className={`bq-opt${on ? ' on' : ''}${b.full ? ' full' : ''}${has ? ' has' : ''}`} style={{ '--c': b.color }}
            onClick={() => !has && toggle(b.key)} disabled={has} aria-pressed={on}>
            <span className="bq-check">{(on || has) && <Check size={14} weight="bold" />}</span>
            <span className="bq-opt-txt">
              <strong>{b.label}{b.soon && <em>Bientôt</em>}</strong>
              <small>{has ? 'Déjà actif' : b.desc}</small>
            </span>
            <b>{money(priceOf(prices, b.key))}<small>/semaine</small></b>
            {b.full && save > 0 && <span className="bq-save">−{money(save)} / semaine</span>}
          </button>
        )
      })}
      {value.length > 0 && <p className="bq-total">Total : <b>{money(totalOf(prices, value))}</b> par semaine</p>}
    </div>
  )
}

/* Pub d'abonnement : s'ouvre a la place d'un contenu verrouille */
export function Upsell({ bouquet, user, token, onUser, onClose }) {
  const b = bouquetOf(bouquet) || bouquetOf('full')
  const full = bouquetOf('full')
  const prices = user.prices
  const save = separateTotal(prices) - priceOf(prices, 'full')
  const [busy, setBusy] = useState(false)
  const wanted = user.wanted ?? []
  const asked = (k) => wanted.includes(k)

  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])

  async function want(k) {
    if (asked(k)) return
    setBusy(true)
    const next = k === 'full' ? ['full'] : [...wanted.filter((x) => x !== 'full'), k]
    const { data, error } = await supabase.rpc('pub_set_wanted', { p_token: token, p_wanted: next })
    setBusy(false)
    if (!error && data) onUser(data)
  }

  return createPortal(
    <div className="bq-overlay" onClick={onClose}>
      <div className="bq-ad" style={{ '--c': b.color }} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Abonnement ${b.label}`}>
        <button className="bq-close" onClick={onClose} aria-label="Fermer"><X size={20} weight="bold" /></button>
        <div className="bq-ad-visual">
          <span className="bq-ad-glow" />
          <span className="bq-ad-lock"><LockSimple size={18} weight="fill" /> Contenu réservé</span>
          <BouquetMark b={b} size={150} />
        </div>
        <div className="bq-ad-body">
          <span className="bq-ad-kicker"><Sparkle size={14} weight="fill" /> {b.code}</span>
          <h2>Débloque {b.label}</h2>
          <div className="bq-ad-price"><strong>{money(priceOf(prices, b.key))}</strong><span>par semaine</span></div>
          <ul className="bq-perks">
            {PERKS[b.key].map((p) => <li key={p}><Check size={16} weight="bold" /> {p}</li>)}
          </ul>
          {asked(b.key) ? (
            <div className="bq-asked"><Clock size={18} weight="bold" /> Demande envoyée : règle ton abonnement chez Lifeinvader pour l'activer.</div>
          ) : (
            <button className="bq-cta" onClick={() => want(b.key)} disabled={busy}>Je veux {b.label}</button>
          )}
          {!b.full && (
            <button className={`bq-alt${asked('full') ? ' done' : ''}`} onClick={() => want('full')} disabled={busy || asked('full')}>
              <Crown size={18} weight="fill" />
              <span><strong>{asked('full') ? 'Bouquet complet demandé' : `Ou tout débloquer : ${money(priceOf(prices, 'full'))} / semaine`}</strong>
                <small>{full.desc}{save > 0 ? `, soit ${money(save)} d’économie par semaine` : ''}</small></span>
            </button>
          )}
          <p className="bq-how">{user.contact} Donne ton pseudo <b>@{user.username}</b> à l'employé.</p>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/* Profil : mes bouquets et mes demandes */
export function MyBouquets({ user, token, onUser, toast }) {
  const [want, setWant] = useState(user.wanted ?? [])
  const [busy, setBusy] = useState(false)
  useEffect(() => { setWant(user.wanted ?? []) }, [user.wanted])
  const subs = user.subs ?? []
  const dirty = JSON.stringify([...want].sort()) !== JSON.stringify([...(user.wanted ?? [])].sort())

  async function save() {
    setBusy(true)
    const { data, error } = await supabase.rpc('pub_set_wanted', { p_token: token, p_wanted: want })
    setBusy(false)
    if (error) return toast('Impossible d’enregistrer ta demande.', true)
    onUser(data)
    toast(want.length ? 'Demande enregistrée' : 'Demande annulée')
  }

  return (
    <div className="bq-mine">
      <div className="bq-active">
        {subs.length === 0 && <p className="col-empty">Aucun bouquet actif. Tu as accès aux catalogues et aux {Number(user.free_magazines ?? 2)} magazines offerts.</p>}
        {subs.map((s) => {
          const b = bouquetOf(s.bouquet)
          return (
            <div key={s.bouquet} className="bq-on" style={{ '--c': b?.color }}>
              <BouquetMark b={b} size={34} />
              <div><strong>{b?.label}</strong><small>Actif jusqu'au {fmtDay(s.until)}</small></div>
              <Check size={18} weight="bold" />
            </div>
          )
        })}
      </div>
      <h3>Ajouter des bouquets</h3>
      <BouquetPicker prices={user.prices} value={want} onChange={setWant} subs={subs} />
      {dirty && <button className="btn" onClick={save} disabled={busy}>{busy ? 'Enregistrement…' : 'Envoyer ma demande'}</button>}
      {(user.wanted ?? []).length > 0 && !dirty && (
        <p className="bq-pending"><Clock size={16} weight="bold" /> Demande en attente : {(user.wanted ?? []).map((k) => bouquetOf(k)?.label).join(', ')}. {user.contact}</p>
      )}
    </div>
  )
}
