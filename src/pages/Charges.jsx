import { useCallback, useEffect, useState } from 'react'
import { Plus, Trash, Wallet } from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { money } from '../lib/perms'
import { errText, fmtDayTime } from '../lib/compta'
import { WeekPicker } from './Billing'

const CATS = ['Loyer', 'Matériel', 'Véhicules', 'Carburant', 'Fournitures', 'Prestataires', 'Taxes', 'Autre']

export default function Charges() {
  const { token } = useAuth()
  const [week, setWeek] = useState(null)
  const [list, setList] = useState(null)
  const [f, setF] = useState({ label: '', category: CATS[0], amount: '' })
  const [err, setErr] = useState('')
  const load = useCallback(() => supabase.rpc('charge_list', { p_token: token, p_week: week }).then(({ data, error }) => {
    if (error) return setErr(errText(error))
    setList(data ?? [])
  }), [token, week])
  useEffect(() => { load() }, [load])

  async function add(e) {
    e.preventDefault()
    setErr('')
    const { error } = await supabase.rpc('charge_add', { p_token: token, p_label: f.label, p_category: f.category, p_amount: Number(f.amount) })
    if (error) return setErr(errText(error))
    setF({ ...f, label: '', amount: '' })
    load()
  }
  async function del(c) {
    if (!confirm(`Supprimer la charge « ${c.label} » (${money(c.amount)}) ?`)) return
    const { error } = await supabase.rpc('charge_delete', { p_token: token, p_id: c.id })
    if (error) return alert(errText(error))
    load()
  }
  const total = (list ?? []).reduce((a, c) => a + Number(c.amount), 0)

  return (
    <>
      <header className="page-title">
        <span className="kicker">Compta</span>
        <h1>Charges</h1>
        <p className="sub">Toutes les dépenses de l'entreprise. Elles sont retirées du chiffre d'affaires dans la compta globale de la semaine.</p>
      </header>
      {week === null && (
        <form className="inv-line panel charge-line" onSubmit={add}>
          <label className="inv-f svc">Libellé<input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="Ex : Loyer des bureaux" required /></label>
          <label className="inv-f">Catégorie
            <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</select>
          </label>
          <label className="inv-f small">Montant ($)<input type="number" min="1" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required /></label>
          <button className="btn inv-ok"><Plus size={18} weight="bold" /> Ajouter</button>
          {err && <p className="msg inv-err">{err}</p>}
        </form>
      )}
      <div className="filters">
        <WeekPicker token={token} value={week} onChange={setWeek} />
        <span className="charge-total"><Wallet size={18} /> Total : <b>{money(total)}</b></span>
      </div>
      {list && !list.length && <div className="empty"><strong>Aucune charge</strong><p>{week ? 'Aucune dépense cette semaine-là.' : 'Ajoute les dépenses de la semaine avec le formulaire ci-dessus.'}</p></div>}
      {list?.length > 0 && (
        <div className="card table-card">
          <table>
            <thead><tr><th>Libellé</th><th>Catégorie</th><th>Montant</th><th>Ajoutée</th>{week === null && <th />}</tr></thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <td>{c.label}</td><td><span className="tag off">{c.category || '—'}</span></td><td>{money(c.amount)}</td>
                  <td className="muted">{fmtDayTime(c.created_at)}<small>{c.by}</small></td>
                  {week === null && <td><button className="icon-btn" onClick={() => del(c)}><Trash size={16} /></button></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
