import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Gift, UsersThree, Buildings, Handshake, MapPin, Phone, Copy, Check, ArrowUp, ArrowDown, PencilSimple, EyeSlash, Ticket } from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import Modal from '../components/Modal'
import ImageDrop from '../components/ImageDrop'
import { ask } from '../lib/dialog'

const AUD = {
  tous: { label: 'Employés et entreprise', short: 'Tout le monde', icon: Handshake },
  employes: { label: 'Employés', short: 'Employés', icon: UsersThree },
  entreprise: { label: 'Entreprise', short: 'Entreprise', icon: Buildings },
}
const COLORS = ['#e3121a', '#ff7a00', '#f5b301', '#18b663', '#1aa6e0', '#2f6bff', '#7a1fd8', '#e0338a', '#9aa0a6']
const ERR = {
  partenaire_et_avantage_requis: 'Le partenaire et l’avantage sont obligatoires.',
  interdit: 'Seul le patron peut modifier les avantages.',
  introuvable: 'Cet avantage n’existe plus.',
}
const say = (e) => (/function|schema cache/i.test(e.message) ? 'Installe d’abord supabase/avantages.sql dans le SQL Editor de Supabase.' : ERR[e.message] || e.message)

function PerkForm({ item, token, onClose, onDone }) {
  const [f, setF] = useState({
    partner: item.partner ?? '', logo: item.logo_url ?? '', title: item.title ?? '', details: item.details ?? '',
    audience: item.audience ?? 'tous', category: item.category ?? '', code: item.code ?? '', contact: item.contact ?? '',
    address: item.address ?? '', color: item.color ?? '#e3121a', active: item.active ?? true,
  })
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  async function save(e) {
    e.preventDefault()
    const { error } = await supabase.rpc('perk_save', {
      p_token: token, p_id: item.id ?? null, p_partner: f.partner, p_logo: f.logo || null, p_title: f.title, p_details: f.details,
      p_audience: f.audience, p_category: f.category, p_code: f.code, p_contact: f.contact, p_address: f.address, p_color: f.color, p_active: f.active,
    })
    if (error) return setErr(say(error))
    onDone()
  }
  async function del() {
    if (!await ask(`Supprimer l’avantage « ${item.title} » de ${item.partner} ?`)) return
    const { error } = await supabase.rpc('perk_delete', { p_token: token, p_id: item.id })
    if (error) return setErr(say(error))
    onDone()
  }

  return (
    <Modal title={item.id ? 'Modifier l’avantage' : 'Nouvel avantage'} onClose={onClose} wide>
      <form className="form" onSubmit={save}>
        <div className="pk-form-grid">
          <div>
            <label>Logo du partenaire</label>
            <ImageDrop value={f.logo} onChange={(v) => setF((s) => ({ ...s, logo: v }))} crop={{ aspect: 1, title: 'Logo du partenaire' }} />
          </div>
          <div className="pk-form-col">
            <label>Partenaire<input value={f.partner} onChange={set('partner')} placeholder="Ex : Benny’s Original Motorworks" required autoFocus /></label>
            <label>Avantage<input value={f.title} onChange={set('title')} placeholder="Ex : −20 % sur toutes les réparations" required /></label>
            <label>Catégorie<input value={f.category} onChange={set('category')} placeholder="Ex : Garage, Restaurant, Vêtements" /></label>
          </div>
        </div>
        <label className="lbl">Pour qui</label>
        <div className="pk-aud-pick">
          {Object.entries(AUD).map(([k, a]) => (
            <button type="button" key={k} className={f.audience === k ? 'on' : ''} onClick={() => setF({ ...f, audience: k })}>
              <a.icon size={18} weight={f.audience === k ? 'fill' : 'regular'} /> {a.label}
            </button>
          ))}
        </div>
        <label>Détails et conditions<textarea rows={3} value={f.details} onChange={set('details')} placeholder="Ex : Sur présentation de la carte Lifeinvader, hors pièces de performance." /></label>
        <div className="pk-form-row">
          <label>Code ou mot de passe<input value={f.code} onChange={set('code')} placeholder="Ex : LIFE20" /></label>
          <label>Contact<input value={f.contact} onChange={set('contact')} placeholder="Ex : 555-0199 (Benny)" /></label>
        </div>
        <label>Adresse<input value={f.address} onChange={set('address')} placeholder="Ex : Strawberry Avenue, New Santos" /></label>
        <label className="lbl">Couleur de la case</label>
        <div className="pk-colors">
          {COLORS.map((c) => <button type="button" key={c} className={f.color === c ? 'on' : ''} style={{ '--c': c }} onClick={() => setF({ ...f, color: c })} aria-label={`Couleur ${c}`} />)}
        </div>
        <label className="check"><input type="checkbox" checked={f.active} onChange={set('active')} /> <span>Visible par les employés</span></label>
        {err && <p className="msg">{err}</p>}
        <div className="editor-actions">
          {item.id && <button type="button" className="btn danger" onClick={del}>Supprimer</button>}
          <span className="grow" />
          <button className="btn">Enregistrer</button>
        </div>
      </form>
    </Modal>
  )
}

function PerkCard({ p, i, isBoss, first, last, onEdit, onMove }) {
  const [copied, setCopied] = useState(false)
  const A = AUD[p.audience] ?? AUD.tous
  async function copy(e) {
    e.stopPropagation()
    try { await navigator.clipboard.writeText(p.code) } catch { /* presse-papiers indisponible */ }
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  function tilt(e) {
    const r = e.currentTarget.getBoundingClientRect()
    e.currentTarget.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`)
    e.currentTarget.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`)
  }
  return (
    <article className={`pk-card${p.active ? '' : ' off'}`} style={{ '--c': p.color, '--d': `${i * 50}ms` }} onMouseMove={tilt}>
      <div className="pk-top">
        <span className="pk-logo" style={p.logo_url ? { backgroundImage: `url(${p.logo_url})` } : undefined}>{!p.logo_url && p.partner.charAt(0)}</span>
        <div className="pk-partner">
          <strong>{p.partner}</strong>
          {p.category && <small>{p.category}</small>}
        </div>
        <span className={`pk-aud ${p.audience}`}><A.icon size={14} weight="fill" /> {A.short}</span>
      </div>
      <h3 className="pk-title">{p.title}</h3>
      {p.details && <p className="pk-details">{p.details}</p>}
      {(p.code || p.contact || p.address) && (
        <div className="pk-meta">
          {p.code && (
            <button className={`pk-code${copied ? ' ok' : ''}`} onClick={copy} title="Copier le code">
              <Ticket size={16} weight="fill" /><b>{p.code}</b>{copied ? <Check size={14} weight="bold" /> : <Copy size={14} />}
            </button>
          )}
          {p.contact && <span><Phone size={15} weight="fill" /> {p.contact}</span>}
          {p.address && <span><MapPin size={15} weight="fill" /> {p.address}</span>}
        </div>
      )}
      {isBoss && (
        <div className="pk-tools">
          {!p.active && <span className="tag off"><EyeSlash size={13} /> Masqué</span>}
          <span className="grow" />
          <button className="icon-btn" onClick={() => onMove(p, -1)} disabled={first} aria-label="Avancer"><ArrowUp size={16} /></button>
          <button className="icon-btn" onClick={() => onMove(p, 1)} disabled={last} aria-label="Reculer"><ArrowDown size={16} /></button>
          <button className="btn small ghost" onClick={() => onEdit(p)}><PencilSimple size={15} /> Modifier</button>
        </div>
      )}
    </article>
  )
}

export default function Perks() {
  const { token, isBoss } = useAuth()
  const [list, setList] = useState(null)
  const [err, setErr] = useState('')
  const [edit, setEdit] = useState(null)
  const [aud, setAud] = useState('all')

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('perk_list', { p_token: token })
    if (error) return setErr(say(error))
    setErr('')
    setList(data ?? [])
  }, [token])
  useEffect(() => { load() }, [load])

  async function move(p, dir) {
    const { error } = await supabase.rpc('perk_move', { p_token: token, p_id: p.id, p_dir: dir })
    if (error) return setErr(say(error))
    load()
  }

  const counts = useMemo(() => ({
    all: list?.length ?? 0,
    employes: list?.filter((p) => p.audience !== 'entreprise').length ?? 0,
    entreprise: list?.filter((p) => p.audience !== 'employes').length ?? 0,
  }), [list])
  const shown = list?.filter((p) => aud === 'all' || p.audience === 'tous' || p.audience === aud)

  return (
    <>
      <header className="page-title">
        <span className="kicker">Partenariats</span>
        <h1>Avantages</h1>
      </header>
      <div className="filters">
        <div className="pk-tabs" role="tablist">
          <button role="tab" aria-selected={aud === 'all'} className={aud === 'all' ? 'on' : ''} onClick={() => setAud('all')}><Gift size={17} /> Tous <i>{counts.all}</i></button>
          <button role="tab" aria-selected={aud === 'employes'} className={aud === 'employes' ? 'on' : ''} onClick={() => setAud('employes')}><UsersThree size={17} /> Employés <i>{counts.employes}</i></button>
          <button role="tab" aria-selected={aud === 'entreprise'} className={aud === 'entreprise' ? 'on' : ''} onClick={() => setAud('entreprise')}><Buildings size={17} /> Entreprise <i>{counts.entreprise}</i></button>
        </div>
        {isBoss && <button className="btn" onClick={() => setEdit({})} disabled={!list}><Plus size={18} /> Ajouter un avantage</button>}
      </div>
      {err && <p className="msg" style={{ marginBottom: 16 }}>{err}</p>}
      {list && shown.length === 0 && (
        <div className="empty"><span className="tile big"><Gift size={26} weight="duotone" /></span><strong>Aucun avantage pour l’instant</strong>{isBoss && <p>Ajoute les avantages négociés avec tes partenaires en ville.</p>}</div>
      )}
      <div className="pk-grid">
        {shown?.map((p, i) => (
          <PerkCard key={p.id} p={p} i={i} isBoss={isBoss} first={list.indexOf(p) === 0} last={list.indexOf(p) === list.length - 1} onEdit={setEdit} onMove={move} />
        ))}
      </div>
      {edit && <PerkForm item={edit} token={token} onClose={() => setEdit(null)} onDone={() => { setEdit(null); load() }} />}
    </>
  )
}
