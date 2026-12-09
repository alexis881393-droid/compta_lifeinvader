import { useCallback, useEffect, useMemo, useState } from 'react'
import { Receipt, Archive, ListBullets, Check, Trash, Plus, UsersThree, Handshake, CurrencyDollar, Package } from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { money } from '../lib/perms'
import { quote, errText, fmtDayTime, weekLabel } from '../lib/compta'
import Mini from '../components/Mini'
import Modal from '../components/Modal'

/* ---------- Ligne de saisie ---------- */
function InvoiceLine({ token, services, staff, partners, onDone }) {
  const [sid, setSid] = useState('')
  const [who, setWho] = useState('')
  const [pid, setPid] = useState('')
  const [followers, setFollowers] = useState('')
  const [client, setClient] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const s = services.find((x) => String(x.id) === sid)
  const p = partners.find((x) => String(x.id) === pid)
  const q = quote(s, p, followers)
  const groups = useMemo(() => {
    const g = {}
    services.filter((x) => x.active).forEach((x) => { (g[x.category || 'Autres'] ??= []).push(x) })
    return Object.entries(g)
  }, [services])
  const ok = s && who && (!s.per_followers || q?.qty > 0)

  async function submit(e) {
    e.preventDefault()
    if (!ok) return
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('invoice_create', {
      p_token: token, p_service: s.id, p_member: who === 'all' ? null : Number(who), p_shared: who === 'all',
      p_partner: p ? p.id : null, p_client: client, p_followers: s.per_followers ? Number(followers) : null,
    })
    setBusy(false)
    if (error) return setErr(errText(error))
    setSid(''); setFollowers(''); setClient('')
    onDone()
  }

  return (
    <form className="inv-line panel" onSubmit={submit}>
      <label className="inv-f svc">Service
        <select value={sid} onChange={(e) => setSid(e.target.value)} required>
          <option value="">Choisir un service…</option>
          {groups.map(([cat, list]) => (
            <optgroup key={cat} label={cat}>
              {list.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name} · {money(x.price)}{x.per_followers ? ` / ${x.per_followers} abonnés` : ''}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <label className="inv-f">Employé
        <select value={who} onChange={(e) => setWho(e.target.value)} required>
          <option value="">Choisir…</option>
          <option value="all">Tout le monde (partagé)</option>
          {staff.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </label>
      <label className="inv-f">Partenaire
        <select value={pid} onChange={(e) => setPid(e.target.value)}>
          <option value="">Aucun</option>
          {partners.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.name}{Number(x.discount) ? ` (−${x.discount} %)` : ''}</option>)}
        </select>
      </label>
      {s?.per_followers && (
        <label className="inv-f small">Abonnés du compte
          <input type="number" min="0" value={followers} onChange={(e) => setFollowers(e.target.value)} placeholder="Ex : 50" required />
        </label>
      )}
      {s?.statuses?.length > 0 && !p && (
        <label className="inv-f">Client
          <input value={client} onChange={(e) => setClient(e.target.value)} placeholder="Nom du client" />
        </label>
      )}
      <div className="inv-f amount">
        <span>Montant</span>
        <output className={q ? 'on' : ''}>
          {q ? money(q.paid) : '—'}
          {q && q.discount > 0 && <small>−{q.discount} % sur {money(q.base)}</small>}
          {q && q.remaining > 0 && <small>acompte, solde {money(q.remaining)} à la livraison</small>}
          {q && s?.per_followers && <small>{q.qty} tranche{q.qty > 1 ? 's' : ''} de {s.per_followers} abonnés</small>}
        </output>
      </div>
      <button className="btn inv-ok" disabled={!ok || busy}><Check size={18} weight="bold" /> Valider</button>
      {err && <p className="msg inv-err">{err}</p>}
    </form>
  )
}

/* ---------- Liste des factures ---------- */
export function InvoiceTable({ list, isBoss, onDelete }) {
  if (!list) return <div className="card skeleton" style={{ height: 160 }} />
  if (!list.length) return <div className="empty"><strong>Aucune facture</strong><p>Les lignes validées apparaissent ici jusqu'à la clôture de la semaine.</p></div>
  return (
    <div className="card table-card">
      <table className="inv-table">
        <thead><tr><th>Service</th><th>Employé</th><th>Partenaire / client</th><th>Total</th><th>Encaissé</th><th>Suivi</th><th>Date</th>{onDelete && isBoss && <th />}</tr></thead>
        <tbody>
          {list.map((i) => (
            <tr key={i.id}>
              <td><b className="inv-code">{i.code}</b> {i.label}{i.qty > 1 ? ` ×${i.qty}` : ''}</td>
              <td>{i.shared ? <span className="tag wait"><UsersThree size={12} /> Tout le monde</span> : i.member || '—'}</td>
              <td>{i.partner ? <span className="tag ok"><Handshake size={12} /> {i.partner}{Number(i.discount) ? ` −${i.discount} %` : ''}</span> : i.client || '—'}</td>
              <td>{money(i.total)}</td>
              <td>{money(i.paid)}{i.remaining > 0 && <small className="inv-rest">solde {money(i.remaining)}</small>}</td>
              <td>{i.statuses?.length ? <span className={`tag ${i.done ? 'ok' : 'wait'}`}>{i.done ? 'Terminée' : i.statuses[i.status]}</span> : <span className="tag off">—</span>}</td>
              <td className="muted">{fmtDayTime(i.created_at)}<small>{i.by}</small></td>
              {onDelete && isBoss && <td><button className="icon-btn" title="Supprimer" onClick={() => onDelete(i)}><Trash size={16} /></button></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/* ---------- Catalogue des services ---------- */
function ServiceForm({ token, s, onClose, onSaved }) {
  const [f, setF] = useState(() => ({
    code: s?.code ?? '', name: s?.name ?? '', category: s?.category ?? '', price: s?.price ?? '',
    per: s?.per_followers ?? '', deposit: s?.deposit_pct ?? 100, statuses: (s?.statuses ?? []).join('\n'), active: s?.active ?? true,
  }))
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  async function save(e) {
    e.preventDefault()
    const statuses = f.statuses.split('\n').map((x) => x.trim()).filter(Boolean)
    const { error } = await supabase.rpc('svc_save', {
      p_token: token, p_id: s?.id ?? null, p_code: f.code, p_name: f.name, p_category: f.category, p_price: Number(f.price) || 0,
      p_per_followers: Number(f.per) || null, p_deposit_pct: Math.min(100, Math.max(1, Number(f.deposit) || 100)),
      p_statuses: Number(f.deposit) < 100 && !statuses.length ? ['En cours', 'Terminé'] : statuses, p_active: f.active, p_position: s?.position ?? 99,
    })
    if (error) return setErr(errText(error))
    onSaved()
  }
  return (
    <Modal title={s ? `Modifier ${s.code}` : 'Nouveau service'} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <div className="form-2">
          <label>Code<input value={f.code} onChange={set('code')} placeholder="MAG-07" required /></label>
          <label>Catégorie<input value={f.category} onChange={set('category')} placeholder="Encarts magazines" /></label>
        </div>
        <label>Nom<input value={f.name} onChange={set('name')} required /></label>
        <div className="form-2">
          <label>Prix ($)<input type="number" min="0" value={f.price} onChange={set('price')} required /></label>
          <label>Payé à la commande (%)<input type="number" min="1" max="100" value={f.deposit} onChange={set('deposit')} /></label>
        </div>
        <label>Prix par tranche d'abonnés (laisser vide sinon)<input type="number" min="0" value={f.per} onChange={set('per')} placeholder="Ex : 10" /></label>
        <label>Étapes de suivi de commande (une par ligne, vide = pas de suivi)
          <textarea rows={4} value={f.statuses} onChange={set('statuses')} placeholder={'Contrat signé\nEn préparation\nLivré'} />
        </label>
        <label className="check"><input type="checkbox" checked={f.active} onChange={set('active')} /> Service actif</label>
        {err && <p className="msg">{err}</p>}
        <div className="row"><button className="btn">Enregistrer</button><button type="button" className="btn ghost" onClick={onClose}>Annuler</button></div>
      </form>
    </Modal>
  )
}

function Services({ token, isBoss, services, reload }) {
  const [edit, setEdit] = useState(null)
  async function del(s) {
    if (!confirm(`Supprimer le service ${s.code} ? Les factures déjà faites restent enregistrées.`)) return
    const { error } = await supabase.rpc('svc_delete', { p_token: token, p_id: s.id })
    if (error) return alert(errText(error))
    reload()
  }
  return (
    <>
      {isBoss && <div className="row" style={{ marginBottom: 16 }}><button className="btn" onClick={() => setEdit({})}><Plus size={16} /> Ajouter un service</button></div>}
      <div className="card table-card">
        <table>
          <thead><tr><th>Code</th><th>Service</th><th>Catégorie</th><th>Prix</th><th>Paiement</th><th>Suivi</th>{isBoss && <th />}</tr></thead>
          <tbody>
            {services.map((s) => (
              <tr key={s.id} className={s.active ? '' : 'dim'}>
                <td><b className="inv-code">{s.code}</b></td>
                <td>{s.name}</td>
                <td className="muted">{s.category}</td>
                <td>{money(s.price)}{s.per_followers ? ` / ${s.per_followers} abonnés` : ''}</td>
                <td>{s.deposit_pct < 100 ? <span className="tag wait">{s.deposit_pct} % à la commande</span> : <span className="tag ok">À la commande</span>}</td>
                <td className="muted">{s.statuses?.length ? s.statuses.join(' → ') : '—'}</td>
                {isBoss && <td className="nowrap"><button className="btn small ghost" onClick={() => setEdit(s)}>Modifier</button> <button className="icon-btn" onClick={() => del(s)}><Trash size={16} /></button></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && <ServiceForm token={token} s={edit.id ? edit : null} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload() }} />}
    </>
  )
}

/* ---------- Archives par semaine ---------- */
export function WeekPicker({ token, value, onChange, current = 'Semaine en cours' }) {
  const [weeks, setWeeks] = useState([])
  useEffect(() => { supabase.rpc('week_list', { p_token: token }).then(({ data }) => setWeeks(data ?? [])) }, [token])
  return (
    <select className="week-pick" value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      {current && <option value="">{current}</option>}
      {!current && !weeks.length && <option value="">Aucune semaine archivée</option>}
      {weeks.map((w) => <option key={w.id} value={w.id}>{weekLabel(w)}</option>)}
    </select>
  )
}

function Archives({ token }) {
  const [week, setWeek] = useState(null)
  const [list, setList] = useState(null)
  useEffect(() => {
    if (!week) return setList([])
    setList(null)
    supabase.rpc('invoice_list', { p_token: token, p_week: week }).then(({ data }) => setList(data ?? []))
  }, [token, week])
  const total = (list ?? []).reduce((a, i) => a + Number(i.paid), 0)
  return (
    <>
      <div className="filters"><WeekPicker token={token} value={week} onChange={setWeek} current={null} />{week && list && <span className="muted">{list.length} factures · {money(total)} encaissés</span>}</div>
      {week ? <InvoiceTable list={list} /> : <div className="empty"><strong>Choisis une semaine</strong><p>Chaque clôture de compta archive les factures de la semaine ici.</p></div>}
    </>
  )
}

export default function Billing() {
  const { token, isBoss } = useAuth()
  const [tab, setTab] = useState('week')
  const [services, setServices] = useState([])
  const [staff, setStaff] = useState([])
  const [partners, setPartners] = useState([])
  const [list, setList] = useState(null)
  const [err, setErr] = useState('')

  const loadRefs = useCallback(async () => {
    const [s, m, p] = await Promise.all([
      supabase.rpc('svc_list', { p_token: token }),
      supabase.rpc('pay_staff', { p_token: token }),
      supabase.rpc('partner_list', { p_token: token }),
    ])
    if (s.error) return setErr(errText(s.error))
    setServices(s.data ?? []); setStaff(m.data ?? []); setPartners(p.data ?? [])
  }, [token])
  const load = useCallback(() => supabase.rpc('invoice_list', { p_token: token, p_week: null }).then(({ data, error }) => {
    if (error) return setErr(errText(error))
    setList(data ?? [])
  }), [token])
  useEffect(() => { loadRefs(); load() }, [loadRefs, load])

  async function del(i) {
    if (!confirm(`Supprimer la facture ${i.code} de ${money(i.total)} ? Le chiffre d'affaires associé est retiré.`)) return
    const { error } = await supabase.rpc('invoice_delete', { p_token: token, p_id: i.id })
    if (error) return alert(errText(error))
    load()
  }

  const total = (list ?? []).reduce((a, i) => a + Number(i.paid), 0)
  const rest = (list ?? []).reduce((a, i) => a + (i.done ? 0 : Number(i.remaining)), 0)

  return (
    <>
      <header className="page-title">
        <span className="kicker">Compta</span>
        <h1>Facturation</h1>
        <p className="sub">Une ligne par service vendu. À la validation, le montant entre dans le chiffre d'affaires de l'employé (ou de toute l'équipe) et dans la compta de la semaine.</p>
      </header>
      {err && <p className="msg" style={{ marginBottom: 16 }}>{err}</p>}
      <div className="tabs" role="tablist">
        <button className={tab === 'week' ? 'on' : ''} onClick={() => setTab('week')}><Receipt size={18} /> Semaine en cours</button>
        <button className={tab === 'arch' ? 'on' : ''} onClick={() => setTab('arch')}><Archive size={18} /> Archives</button>
        <button className={tab === 'svc' ? 'on' : ''} onClick={() => setTab('svc')}><ListBullets size={18} /> Services</button>
      </div>
      {tab === 'week' && (
        <>
          <div className="mini-grid">
            <Mini accent icon={CurrencyDollar} label="Encaissé cette semaine" value={money(total)} />
            <Mini icon={Receipt} label="Factures" value={list?.length ?? '…'} />
            <Mini icon={Package} label="Soldes à encaisser" value={money(rest)} />
            <Mini icon={Handshake} label="Partenaires actifs" value={partners.filter((p) => p.active).length} />
          </div>
          <InvoiceLine token={token} services={services} staff={staff} partners={partners} onDone={load} />
          <InvoiceTable list={list} isBoss={isBoss} onDelete={del} />
        </>
      )}
      {tab === 'arch' && <Archives token={token} />}
      {tab === 'svc' && <Services token={token} isBoss={isBoss} services={services} reload={loadRefs} />}
    </>
  )
}
