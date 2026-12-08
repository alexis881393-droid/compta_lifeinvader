import { useCallback, useEffect, useState } from 'react'
import { CurrencyDollar, ShieldCheck, Plus, Trash, Check } from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { PAGES, DEFAULT_PERMS, money } from '../lib/perms'

function Tarifs({ token }) {
  const [price, setPrice] = useState('')
  const [contact, setContact] = useState('')
  const [state, setState] = useState('')

  useEffect(() => {
    supabase.rpc('settings_get', { p_token: token }).then(({ data }) => {
      if (!data) return
      setPrice(String(data.sub_week_price ?? 5000))
      setContact(data.sub_contact ?? '')
    })
  }, [token])

  async function save(e) {
    e.preventDefault()
    setState('…')
    const n = Math.max(0, Math.round(Number(price) || 0))
    const r1 = await supabase.rpc('settings_set', { p_token: token, p_key: 'sub_week_price', p_value: n })
    const r2 = await supabase.rpc('settings_set', { p_token: token, p_key: 'sub_contact', p_value: contact })
    setState(r1.error || r2.error ? (r1.error || r2.error).message : 'Enregistré')
    setTimeout(() => setState(''), 2000)
  }

  return (
    <section className="panel">
      <header className="panel-head">
        <span className="tile"><CurrencyDollar size={20} weight="duotone" /></span>
        <div><h2>Tarifs</h2><p className="sub">Prix appliqués quand un employé encaisse un abonnement.</p></div>
      </header>
      <form className="form" onSubmit={save}>
        <label>Prix de la semaine d'abonnement à la tablette ($)
          <div className="money-input"><input type="number" min="0" step="100" value={price} onChange={(e) => setPrice(e.target.value)} required /><span>$ / semaine</span></div>
        </label>
        <label>Message affiché aux joueurs qui doivent payer
          <textarea rows={3} value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Ex : Passe à nos bureaux de Rockford Hills ou appelle le 555-0142." />
        </label>
        <div className="row">
          <button className="btn">Enregistrer les tarifs</button>
          {state && <span className="saved">{state === 'Enregistré' && <Check size={16} />} {state}</span>}
        </div>
        <p className="hint-line">Aperçu : « {money(price)} par semaine ».</p>
      </form>
    </section>
  )
}

function GradeCard({ g, token, onChange }) {
  const [name, setName] = useState(g.name)
  const [perms, setPerms] = useState(new Set(g.perms))
  const [state, setState] = useState('')
  const dirty = name !== g.name || perms.size !== g.perms.length || g.perms.some((p) => !perms.has(p))
  const toggle = (k) => setPerms((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n })

  async function save() {
    const { error } = await supabase.rpc('grade_save', { p_token: token, p_id: g.id, p_name: name, p_perms: [...perms], p_position: g.position })
    setState(error ? error.message : 'Enregistré')
    setTimeout(() => setState(''), 1800)
    if (!error) onChange()
  }
  async function del() {
    if (!confirm(`Supprimer le grade « ${g.name} » ? Les employés concernés repasseront sans grade.`)) return
    await supabase.rpc('grade_delete', { p_token: token, p_id: g.id })
    onChange()
  }

  return (
    <div className="grade spot">
      <div className="grade-head">
        <input className="grade-name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nom du grade" />
        <button className="icon-btn" title="Supprimer le grade" onClick={del}><Trash size={16} /></button>
      </div>
      <div className="perm-chips">
        {PAGES.map((p) => (
          <button key={p.key} type="button" className={`perm${perms.has(p.key) ? ' on' : ''}`} onClick={() => toggle(p.key)} aria-pressed={perms.has(p.key)}>
            {perms.has(p.key) && <Check size={13} weight="bold" />}{p.label}
          </button>
        ))}
      </div>
      <div className="row">
        <button className="btn small" disabled={!dirty} onClick={save}>Enregistrer</button>
        {state && <span className="saved">{state}</span>}
      </div>
    </div>
  )
}

function Grades({ token }) {
  const [list, setList] = useState(null)
  const load = useCallback(() => supabase.rpc('grade_list', { p_token: token }).then(({ data }) => setList(data ?? [])), [token])
  useEffect(() => { load() }, [load])

  async function add() {
    await supabase.rpc('grade_save', { p_token: token, p_id: null, p_name: 'Nouveau grade', p_perms: DEFAULT_PERMS, p_position: (list?.length ?? 0) + 1 })
    load()
  }

  return (
    <section className="panel">
      <header className="panel-head">
        <span className="tile"><ShieldCheck size={20} weight="duotone" /></span>
        <div><h2>Grades et accès</h2><p className="sub">Coche les pages que chaque grade peut ouvrir. Le grade s'attribue dans Équipe. Sans grade : À la une, Projets et Chat.</p></div>
        <button className="btn small" onClick={add}><Plus size={16} /> Ajouter un grade</button>
      </header>
      {list && list.length === 0 && <p className="sub">Aucun grade pour l'instant. Crée par exemple « Journaliste », « Photographe », « Rédacteur en chef ».</p>}
      <div className="grades">
        {list?.map((g) => <GradeCard key={`${g.id}-${g.name}-${g.perms.join()}`} g={g} token={token} onChange={load} />)}
      </div>
    </section>
  )
}

export default function Settings() {
  const { token } = useAuth()
  return (
    <>
      <header className="page-title">
        <span className="kicker">Direction</span>
        <h1>Réglages</h1>
        <p className="sub">Les tarifs de l'entreprise et ce que chaque grade peut voir.</p>
      </header>
      <div className="settings-grid">
        <Tarifs token={token} />
        <Grades token={token} />
      </div>
    </>
  )
}
