import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Receipt, Archive, ListBullets, Check, Trash, Plus, UsersThree, Handshake, CurrencyDollar, Package, PencilSimple, ClockCounterClockwise, CaretDown, Gift, Television, MagnifyingGlass, X } from '@phosphor-icons/react'
import { useLive } from '../lib/live'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { money } from '../lib/perms'
import { quote, errText, fmtDayTime, weekLabel } from '../lib/compta'
import { bouquetOf, periodOf } from '../lib/bouquets'
import Mini from '../components/Mini'
import Modal from '../components/Modal'
import { ask, askText, notify } from '../lib/dialog'

/* ---------- Choix des employes (plusieurs, ou tout le monde) ---------- */
function MemberPick({ staff, shared, ids, onChange }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  useEffect(() => {
    if (!open) return
    const out = (e) => !box.current?.contains(e.target) && setOpen(false)
    document.addEventListener('mousedown', out)
    return () => document.removeEventListener('mousedown', out)
  }, [open])
  const names = staff.filter((m) => ids.includes(m.id)).map((m) => m.name)
  const label = shared ? 'Tout le monde (partagé)' : names.length ? names.join(', ') : 'Choisir…'
  const toggle = (id) => onChange({ shared: false, ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] })
  return (
    <div className="mpick" ref={box}>
      <button type="button" className={`mpick-btn${shared || names.length ? ' on' : ''}`} onClick={() => setOpen((o) => !o)}>
        <span>{label}</span>
        {!shared && names.length > 1 && <i>{names.length}</i>}
        <CaretDown size={14} />
      </button>
      {open && (
        <div className="mpick-pop">
          <label className={`mpick-row all${shared ? ' on' : ''}`}>
            <input type="checkbox" checked={shared} onChange={() => onChange({ shared: !shared, ids: [] })} />
            <UsersThree size={16} /> Tout le monde (partagé entre les salariés)
          </label>
          {staff.map((m) => (
            <label key={m.id} className={`mpick-row${ids.includes(m.id) ? ' on' : ''}`}>
              <input type="checkbox" checked={!shared && ids.includes(m.id)} onChange={() => toggle(m.id)} />
              {m.name}{m.admin && <small>admin</small>}
            </label>
          ))}
          {!shared && ids.length > 1 && <p className="mpick-hint">CA partagé en {ids.length} parts égales</p>}
        </div>
      )}
    </div>
  )
}

const groupServices = (services, keepId) => {
  const g = {}
  services.filter((x) => x.active || x.id === keepId).forEach((x) => { (g[x.category || 'Autres'] ??= []).push(x) })
  return Object.entries(g)
}

function ServiceSelect({ services, value, onChange, keepId }) {
  const groups = useMemo(() => groupServices(services, keepId), [services, keepId])
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} required>
      <option value="">Choisir un service…</option>
      {groups.map(([cat, list]) => (
        <optgroup key={cat} label={cat}>
          {list.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name} · {money(x.price)}{x.per_followers ? ` / ${x.per_followers} abonnés` : ''}</option>)}
        </optgroup>
      ))}
    </select>
  )
}

function Amount({ q, s }) {
  return (
    <output className={q ? 'on' : ''}>
      {q ? money(q.paid) : '—'}
      {q && q.discount > 0 && <small>−{q.discount} % sur {money(q.base)}</small>}
      {q && q.remaining > 0 && <small>acompte, solde {money(q.remaining)} à la livraison</small>}
      {q && s?.per_followers && <small>{q.qty} tranche{q.qty > 1 ? 's' : ''} de {s.per_followers} abonnés</small>}
    </output>
  )
}

/* ---------- Saisie d'une facture (un ou plusieurs services, chacun avec ses employes et son partenaire) ---------- */
const newItem = (from) => ({
  key: crypto.randomUUID(), sid: '', unit: '', followers: '', count: '1', client: '',
  team: from ? { shared: from.team.shared, ids: [...from.team.ids] } : { shared: false, ids: [] }, pid: from?.pid ?? '',
})

function ItemRow({ it, n, services, staff, partners, onChange, onRemove }) {
  const s = services.find((x) => String(x.id) === it.sid)
  const p = partners.find((x) => String(x.id) === it.pid)
  const q = quote(s, p, it.followers, it.unit, it.count)
  const set = (patch) => onChange({ ...it, ...patch })
  function pick(v) {
    const x = services.find((y) => String(y.id) === v)
    set({ sid: v, unit: x ? String(Number(x.price)) : '', followers: '' })
  }
  const cnt = Number(it.count) || 1
  return (
    <div className="inv-item">
      <span className="inv-num">{n}</span>
      <div className="inv-item-body">
        <div className="inv-row main">
          <label className="inv-f svc">Service<ServiceSelect services={services} value={it.sid} onChange={pick} /></label>
          <label className="inv-f count">Nombre
            <div className="qty-step">
              <button type="button" onClick={() => set({ count: String(Math.max(1, cnt - 1)) })} disabled={cnt <= 1} aria-label="Moins">−</button>
              <input type="number" min="1" max="999" step="1" value={it.count} onChange={(e) => set({ count: e.target.value })} />
              <button type="button" onClick={() => set({ count: String(Math.min(999, cnt + 1)) })} aria-label="Plus">+</button>
            </div>
          </label>
          <label className="inv-f price">Prix unitaire{s?.per_followers ? ` / ${s.per_followers} abonnés` : ''}
            <input type="number" min="0" step="1" value={it.unit} onChange={(e) => set({ unit: e.target.value })} placeholder="—" disabled={!s} />
          </label>
          <div className="inv-f amount"><span>Montant</span><Amount q={q} s={s} /></div>
        </div>
        <div className="inv-row meta">
          <div className="inv-f team">Employés<MemberPick staff={staff} shared={it.team.shared} ids={it.team.ids} onChange={(team) => set({ team })} /></div>
          <label className="inv-f partner">Partenaire
            <select value={it.pid} onChange={(e) => set({ pid: e.target.value })}>
              <option value="">Aucun</option>
              {partners.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.name}{Number(x.discount) ? ` (−${x.discount} %)` : ''}</option>)}
            </select>
          </label>
          {s?.per_followers && (
            <label className="inv-f small">Abonnés du compte
              <input type="number" min="0" value={it.followers} onChange={(e) => set({ followers: e.target.value })} placeholder="Ex : 50" required />
            </label>
          )}
          {s?.statuses?.length > 0 && !p && (
            <label className="inv-f client">Client
              <input value={it.client} onChange={(e) => set({ client: e.target.value })} placeholder="Nom du client" />
            </label>
          )}
        </div>
        {s && it.unit !== '' && Number(it.unit) !== Number(s.price) && <p className="inv-note">Prix modifié : catalogue {money(s.price)}</p>}
      </div>
      {onRemove && <button type="button" className="icon-btn inv-rm" onClick={onRemove} title="Retirer ce service" aria-label="Retirer ce service"><Trash size={16} /></button>}
    </div>
  )
}

function InvoiceLine({ token, services, staff, partners, onDone }) {
  const [items, setItems] = useState(() => [newItem()])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const rows = items.map((it) => {
    const s = services.find((x) => String(x.id) === it.sid)
    const p = partners.find((x) => String(x.id) === it.pid)
    return { it, s, p, q: quote(s, p, it.followers, it.unit, it.count) }
  })
  const filled = rows.filter((r) => r.s)
  const ok = filled.length > 0 && filled.every(({ it, s, q }) => (!s.per_followers || q?.qty > 0) && it.unit !== '' && Number(it.unit) >= 0
    && Number.isInteger(Number(it.count)) && Number(it.count) >= 1 && Number(it.count) <= 999 && (it.team.shared || it.team.ids.length))
  const nb = filled.reduce((a, r) => a + (Number(r.it.count) || 1), 0)
  const sum = filled.reduce((a, r) => ({ total: a.total + (r.q?.total || 0), paid: a.paid + (r.q?.paid || 0) }), { total: 0, paid: 0 })
  const missingTeam = filled.some((r) => !r.it.team.shared && !r.it.team.ids.length)

  const setItem = (k) => (v) => setItems((l) => l.map((x) => (x.key === k ? v : x)))

  async function submit(e) {
    e.preventDefault()
    if (!ok) return
    setBusy(true); setErr('')
    const payload = filled.map(({ it, s, p }) => ({
      service: s.id, unit: Number(it.unit), followers: s.per_followers ? Number(it.followers) : null, count: Number(it.count) || 1,
      members: it.team.shared ? [] : it.team.ids, shared: it.team.shared, partner: p ? p.id : null, client: p ? '' : it.client,
    }))
    const { error } = await supabase.rpc('invoice_create_many', { p_token: token, p_items: payload })
    setBusy(false)
    if (error) return setErr(errText(error))
    setItems([newItem()])
    onDone()
  }

  return (
    <form className="inv-form panel" onSubmit={submit}>
      <div className="inv-items">
        {items.map((it, i) => (
          <ItemRow key={it.key} it={it} n={i + 1} services={services} staff={staff} partners={partners} onChange={setItem(it.key)}
            onRemove={items.length > 1 ? () => setItems((l) => l.filter((x) => x.key !== it.key)) : null} />
        ))}
      </div>
      <div className="inv-foot">
        <button type="button" className="btn ghost small" onClick={() => setItems((l) => [...l, newItem(l[l.length - 1])])} disabled={items.length >= 20}><Plus size={16} /> Ajouter un service</button>
        <span className="grow" />
        {missingTeam && <span className="inv-warn">Choisis les employés de chaque service</span>}
        {nb > 1 && (
          <span className="inv-sum">{nb} services · total <b>{money(sum.total)}</b>{sum.paid < sum.total && <> · encaissé maintenant <b>{money(sum.paid)}</b></>}</span>
        )}
        <button className="btn inv-ok" disabled={!ok || busy}><Check size={18} weight="bold" /> {filled.length > 1 ? 'Valider la facture' : 'Valider'}</button>
      </div>
      {err && <p className="msg inv-err">{err}</p>}
    </form>
  )
}

/* ---------- Modification d'une ligne (motif obligatoire) ---------- */
function InvoiceEdit({ token, inv, services, staff, partners, onClose, onSaved }) {
  const [sid, setSid] = useState(String(inv.service_id ?? ''))
  const [team, setTeam] = useState({ shared: inv.shared, ids: inv.shared ? [] : (inv.members ?? []).map((m) => m.id) })
  const [pid, setPid] = useState(inv.partner_id ? String(inv.partner_id) : '')
  const [followers, setFollowers] = useState(inv.per_followers ? String((inv.qty / (inv.count || 1)) * inv.per_followers) : '')
  const [client, setClient] = useState(inv.client ?? '')
  const [unit, setUnit] = useState(String(Number(inv.unit)))
  const [count, setCount] = useState(String(inv.count ?? 1))
  const [reason, setReason] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const s = services.find((x) => String(x.id) === sid)
  const p = partners.find((x) => String(x.id) === pid)
  const q = quote(s, p, followers, unit, count)
  // les membres deja sur la ligne restent choisissables meme s'ils ne sont plus dans la liste
  const people = useMemo(() => {
    const extra = (inv.members ?? []).filter((m) => !staff.some((x) => x.id === m.id))
    return [...staff, ...extra]
  }, [staff, inv.members])

  function pickService(v) {
    setSid(v)
    const x = services.find((y) => String(y.id) === v)
    if (x) setUnit(String(Number(x.price)))
  }

  async function save(e) {
    e.preventDefault()
    if (!reason.trim()) return setErr('Indique pourquoi la ligne est modifiée.')
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('invoice_update', {
      p_token: token, p_id: inv.id, p_service: Number(sid), p_members: team.shared ? [] : team.ids, p_shared: team.shared,
      p_partner: pid ? Number(pid) : null, p_client: client, p_followers: s?.per_followers ? Number(followers) : null,
      p_unit: unit === '' ? null : Number(unit), p_reason: reason, p_count: Number(count) || 1,
    })
    setBusy(false)
    if (error) return setErr(errText(error))
    onSaved()
  }

  return (
    <Modal title={`Modifier la ligne ${inv.code}`} onClose={onClose} wide>
      <form className="form" onSubmit={save}>
        <label>Service<ServiceSelect services={services} value={sid} onChange={pickService} keepId={inv.service_id} /></label>
        <div className="form-2">
          <div className="lbl">Employés<MemberPick staff={people} shared={team.shared} ids={team.ids} onChange={setTeam} /></div>
          <label>Partenaire
            <select value={pid} onChange={(e) => setPid(e.target.value)}>
              <option value="">Aucun</option>
              {partners.filter((x) => x.active || String(x.id) === pid).map((x) => <option key={x.id} value={x.id}>{x.name}{Number(x.discount) ? ` (−${x.discount} %)` : ''}</option>)}
            </select>
          </label>
        </div>
        <div className="form-2">
          <label>Prix unitaire{s?.per_followers ? ` (par ${s.per_followers} abonnés)` : ''}<input type="number" min="0" value={unit} onChange={(e) => setUnit(e.target.value)} /></label>
          <label>Nombre<input type="number" min="1" max="999" step="1" value={count} onChange={(e) => setCount(e.target.value)} /></label>
        </div>
        <div className="form-2">
          {s?.per_followers
            ? <label>Abonnés du compte<input type="number" min="0" value={followers} onChange={(e) => setFollowers(e.target.value)} /></label>
            : <label>Client<input value={client} onChange={(e) => setClient(e.target.value)} placeholder="Nom du client" /></label>}
        </div>
        <div className="inv-f amount"><span>Nouveau montant</span><Amount q={q} s={s} /></div>
        {inv.done && inv.statuses?.length > 0 && <p className="hint-line">Commande déjà validée : la ligne reste payée en entier.</p>}
        <label>Motif de la modification (obligatoire)
          <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex : erreur de prix, oubli d'un employé, remise négociée…" required />
        </label>
        {err && <p className="msg">{err}</p>}
        <div className="row"><button className="btn" disabled={busy || !reason.trim() || !sid}><Check size={16} /> Enregistrer la modification</button><button type="button" className="btn ghost" onClick={onClose}>Annuler</button></div>
      </form>
    </Modal>
  )
}

/* ---------- Historique d'une ligne ---------- */
const fmtVal = (f, v) => (v == null || v === '' ? '—' : /Prix|Total/.test(f) ? money(v) : String(v))
function History({ inv, onClose }) {
  return (
    <Modal title={`Historique ${inv.code}`} onClose={onClose}>
      <ol className="hist">
        {(inv.history ?? []).map((h, k) => (
          <li key={k} className={`hist-${h.action}`}>
            <div className="hist-head"><b>{h.action === 'creation' ? 'Créée' : h.action === 'modification' ? 'Modifiée' : 'Supprimée'}</b><span>{fmtDayTime(h.at)}{h.by ? ` · ${h.by}` : ''}</span></div>
            {h.reason && <p className="hist-reason">« {h.reason} »</p>}
            {h.changes?.length > 0 && (
              <ul className="hist-ch">{h.changes.map((c, j) => <li key={j}><span>{c.field}</span> <s>{fmtVal(c.field, c.from)}</s> → <b>{fmtVal(c.field, c.to)}</b></li>)}</ul>
            )}
          </li>
        ))}
        {!inv.history?.length && <li className="muted">Pas d'historique (ligne créée avant le journal).</li>}
      </ol>
    </Modal>
  )
}

const batchNo = (b) => `F-${String(b).slice(0, 4).toUpperCase()}`
const teamCell = (i) => (i.shared
  ? <span className="tag wait"><UsersThree size={12} /> Tout le monde</span>
  : i.members?.length > 1 ? <span title="CA partagé à parts égales">{i.member} <small className="muted">({i.members.length} parts)</small></span> : i.member || '—')

/* ---------- Liste des factures ---------- */
export function InvoiceTable({ list, onEdit, onDelete, onHistory }) {
  if (!list) return <div className="card skeleton" style={{ height: 160 }} />
  if (!list.length) return <div className="empty"><strong>Aucune facture</strong><p>Les lignes validées apparaissent ici jusqu'à la clôture de la semaine.</p></div>
  const tools = onEdit || onDelete || onHistory
  return (
    <div className="card table-card">
      <table className="inv-table">
        <thead><tr><th>Service</th><th>Employés</th><th>Partenaire / client</th><th>Total</th><th>Encaissé</th><th>Suivi</th><th>Date</th>{tools && <th />}</tr></thead>
        <tbody>
          {list.map((i, k) => {
            const edited = i.history?.some((h) => h.action === 'modification')
            const group = i.batch ? list.filter((x) => x.batch === i.batch) : null
            const head = group && group.length > 1 && list[k - 1]?.batch !== i.batch
            return (
              <Fragment key={i.id}>
              {head && (
                <tr className="inv-group">
                  <td colSpan={tools ? 8 : 7}>
                    <Receipt size={15} weight="fill" /> Facture <b>{batchNo(i.batch)}</b> · {group.length} services · total <b>{money(group.reduce((a, x) => a + Number(x.total), 0))}</b> · encaissé {money(group.reduce((a, x) => a + Number(x.paid), 0))}
                  </td>
                </tr>
              )}
              <tr className={group && group.length > 1 ? 'in-group' : undefined}>
                <td><b className="inv-code">{i.code}</b> {i.label}{i.qty > 1 ? ` ×${i.qty}` : ''}{edited && <button className="tag edit-tag" onClick={() => onHistory?.(i)} title="Voir les modifications">modifiée</button>}</td>
                <td>{teamCell(i)}</td>
                <td>{i.partner ? <span className="tag ok"><Handshake size={12} /> {i.partner}{Number(i.discount) ? ` −${i.discount} %` : ''}</span> : i.client || '—'}</td>
                <td>{money(i.total)}</td>
                <td>{money(i.paid)}{i.remaining > 0 && <small className="inv-rest">solde {money(i.remaining)}</small>}</td>
                <td>{i.statuses?.length ? <span className={`tag ${i.done ? 'ok' : 'wait'}`}>{i.done ? 'Terminée' : i.statuses[i.status]}</span> : <span className="tag off">—</span>}</td>
                <td className="muted">{fmtDayTime(i.created_at)}<small>{i.by}</small></td>
                {tools && (
                  <td className="nowrap">
                    {onHistory && <button className="icon-btn" title="Historique" onClick={() => onHistory(i)}><ClockCounterClockwise size={16} /></button>}
                    {onEdit && <button className="icon-btn" title="Modifier" onClick={() => onEdit(i)}><PencilSimple size={16} /></button>}
                    {onDelete && <button className="icon-btn" title="Supprimer" onClick={() => onDelete(i)}><Trash size={16} /></button>}
                  </td>
                )}
              </tr>
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/* ---------- Filtres des factures ---------- */
const STATES = [
  { k: 'all', label: 'Toutes' },
  { k: 'open', label: 'En cours', test: (i) => i.statuses?.length > 0 && !i.done },
  { k: 'done', label: 'Terminées', test: (i) => i.done },
  { k: 'due', label: 'Solde dû', test: (i) => !i.done && Number(i.remaining) > 0 },
  { k: 'edited', label: 'Modifiées', test: (i) => i.history?.some((h) => h.action === 'modification') },
]
const EMPTY_F = { q: '', member: '', partner: '', service: '', state: 'all' }
const norm = (v) => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()

export function FilteredInvoices({ list, ...table }) {
  const [f, setF] = useState(EMPTY_F)
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target ? e.target.value : e }))
  const opts = useMemo(() => {
    const members = new Map(), partners = new Map(), services = new Map()
    ;(list ?? []).forEach((i) => {
      (i.members ?? []).forEach((m) => members.set(String(m.id), m.name))
      if (i.partner_id) partners.set(String(i.partner_id), i.partner)
      services.set(i.code, i.label)
    })
    const sort = (m) => [...m.entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1]), 'fr'))
    return { members: sort(members), partners: sort(partners), services: [...services.entries()].sort((a, b) => a[0].localeCompare(b[0])) }
  }, [list])

  const shown = useMemo(() => {
    if (!list) return list
    const st = STATES.find((x) => x.k === f.state)
    const q = norm(f.q.trim())
    return list.filter((i) => {
      if (st?.test && !st.test(i)) return false
      if (f.member === 'shared' ? !i.shared : f.member && !(i.members ?? []).some((m) => String(m.id) === f.member)) return false
      if (f.partner === 'none' ? i.partner_id : f.partner && String(i.partner_id) !== f.partner) return false
      if (f.service && i.code !== f.service) return false
      if (q) {
        const hay = norm([i.code, i.label, i.client, i.partner, i.member, i.by, i.batch ? batchNo(i.batch) : ''].join(' '))
        if (!q.split(/\s+/).every((w) => hay.includes(w))) return false
      }
      return true
    })
  }, [list, f])

  const active = JSON.stringify(f) !== JSON.stringify(EMPTY_F)
  const tot = (shown ?? []).reduce((a, i) => ({ total: a.total + Number(i.total), paid: a.paid + Number(i.paid) }), { total: 0, paid: 0 })
  const count = (k) => (list ?? []).filter((i) => !STATES.find((x) => x.k === k).test || STATES.find((x) => x.k === k).test(i)).length

  return (
    <>
      {list?.length > 0 && (
        <div className="inv-filters">
          <div className="inv-filters-row">
            <label className="inv-search">
              <MagnifyingGlass size={16} />
              <input value={f.q} onChange={set('q')} placeholder="Rechercher : code, client, facture F-…" />
              {f.q && <button type="button" onClick={() => set('q')('')} aria-label="Effacer"><X size={14} weight="bold" /></button>}
            </label>
            <select value={f.member} onChange={set('member')} className={f.member ? 'on' : ''} aria-label="Employé">
              <option value="">Tous les employés</option>
              <option value="shared">Tout le monde (partagé)</option>
              {opts.members.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
            </select>
            <select value={f.partner} onChange={set('partner')} className={f.partner ? 'on' : ''} aria-label="Partenaire">
              <option value="">Tous les partenaires</option>
              <option value="none">Sans partenaire</option>
              {opts.partners.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
            </select>
            <select value={f.service} onChange={set('service')} className={f.service ? 'on' : ''} aria-label="Service">
              <option value="">Tous les services</option>
              {opts.services.map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}
            </select>
          </div>
          <div className="inv-filters-row">
            <div className="inv-chips" role="tablist">
              {STATES.map((x) => (
                <button key={x.k} type="button" role="tab" aria-selected={f.state === x.k} className={f.state === x.k ? 'on' : ''} onClick={() => set('state')(x.k)}>
                  {x.label}<i>{count(x.k)}</i>
                </button>
              ))}
            </div>
            <span className="grow" />
            <span className="inv-filter-sum">{shown?.length ?? 0} ligne{shown?.length > 1 ? 's' : ''}{active ? ` sur ${list.length}` : ''} · total <b>{money(tot.total)}</b> · encaissé <b>{money(tot.paid)}</b></span>
            {active && <button type="button" className="btn ghost small" onClick={() => setF(EMPTY_F)}><X size={14} /> Effacer les filtres</button>}
          </div>
        </div>
      )}
      {list?.length > 0 && shown?.length === 0
        ? <div className="empty"><strong>Aucune ligne ne correspond</strong><p>Change ou efface les filtres.</p></div>
        : <InvoiceTable list={shown} {...table} />}
    </>
  )
}

/* ---------- Lignes supprimees ---------- */
export function DeletedTable({ list, onHistory }) {
  if (!list?.length) return null
  return (
    <>
      <h2 className="sec-title"><Trash size={18} /> Lignes supprimées ({list.length})</h2>
      <div className="card table-card">
        <table className="inv-table deleted">
          <thead><tr><th>Service</th><th>Employés</th><th>Montant</th><th>Motif</th><th>Supprimée</th><th /></tr></thead>
          <tbody>
            {list.map((i) => (
              <tr key={i.id}>
                <td><s><b className="inv-code">{i.code}</b> {i.label}</s></td>
                <td><s>{i.shared ? 'Tout le monde' : i.member || '—'}</s></td>
                <td><s>{money(i.paid)}</s></td>
                <td className="del-reason">« {i.delete_reason} »</td>
                <td className="muted">{fmtDayTime(i.deleted_at)}<small>par {i.deleted_by ?? '—'}</small></td>
                <td><button className="icon-btn" title="Historique" onClick={() => onHistory(i)}><ClockCounterClockwise size={16} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

/* ---------- Abonnements de la tablette ---------- */
export function SubsTable({ list }) {
  if (!list?.length) return null
  const total = list.reduce((a, x) => a + Number(x.amount), 0)
  return (
    <>
      <h2 className="sec-title"><Television size={18} /> Abonnements tablette ({list.length}) · {money(total)}</h2>
      <div className="card table-card">
        <table className="inv-table">
          <thead><tr><th>Bouquet</th><th>Client</th><th>Durée</th><th>Encaissé par</th><th>Montant</th><th>Date</th></tr></thead>
          <tbody>
            {list.map((x) => (
              <tr key={x.id}>
                <td><b className="inv-code">{bouquetOf(x.bouquet)?.code ?? 'ABO'}</b> {bouquetOf(x.bouquet)?.label ?? 'Abonnement'}</td>
                <td>{x.client}{x.partner && <span className="tag ok" style={{ marginLeft: 6 }}><Handshake size={12} /> {x.partner}</span>}</td>
                <td className="muted">{periodOf(x.period)?.label ?? (x.months ? `${x.months} mois` : `${x.weeks} sem.`)}</td>
                <td>{x.by ?? '—'}</td>
                <td>{x.gift ? <span className="tag wait"><Gift size={12} /> Offert</span> : money(x.amount)}</td>
                <td className="muted">{fmtDayTime(x.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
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
    if (!await ask(`Supprimer le service ${s.code} ? Les factures déjà faites restent enregistrées.`)) return
    const { error } = await supabase.rpc('svc_delete', { p_token: token, p_id: s.id })
    if (error) return notify(errText(error))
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

// Lignes, lignes supprimees et abonnements d'une semaine (null = semaine en cours)
function useWeekData(token, week, enabled = true) {
  const [d, setD] = useState({ list: null, deleted: [], subs: [] })
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    if (!enabled) return setD({ list: [], deleted: [], subs: [] })
    const [l, x, a] = await Promise.all([
      supabase.rpc('invoice_list', { p_token: token, p_week: week }),
      supabase.rpc('invoice_deleted', { p_token: token, p_week: week }),
      supabase.rpc('sub_week_list', { p_token: token, p_week: week }),
    ])
    if (l.error) return setErr(errText(l.error))
    setErr(x.error || a.error ? errText(x.error || a.error) : '')
    setD({ list: l.data ?? [], deleted: x.data ?? [], subs: a.data ?? [] })
  }, [token, week, enabled])
  useEffect(() => { load() }, [load])
  useLive(load, 8000, enabled && week === null)
  return { ...d, err, load }
}

function Archives({ token }) {
  const [week, setWeek] = useState(null)
  const [hist, setHist] = useState(null)
  const { list, deleted, subs } = useWeekData(token, week, !!week)
  const total = (list ?? []).reduce((a, i) => a + Number(i.paid), 0) + subs.reduce((a, x) => a + Number(x.amount), 0)
  return (
    <>
      <div className="filters"><WeekPicker token={token} value={week} onChange={setWeek} current={null} />{week && list && <span className="muted">{list.length} factures · {subs.length} abonnements · {money(total)} encaissés</span>}</div>
      {week ? (
        <>
          <FilteredInvoices key={week} list={list} onHistory={setHist} />
          <SubsTable list={subs} />
          <DeletedTable list={deleted} onHistory={setHist} />
        </>
      ) : <div className="empty"><strong>Choisis une semaine</strong><p>Chaque clôture de compta archive les factures de la semaine ici.</p></div>}
      {hist && <History inv={hist} onClose={() => setHist(null)} />}
    </>
  )
}

export default function Billing() {
  const { token, isBoss } = useAuth()
  const [tab, setTab] = useState('week')
  const [services, setServices] = useState([])
  const [staff, setStaff] = useState([])
  const [partners, setPartners] = useState([])
  const [edit, setEdit] = useState(null)
  const [hist, setHist] = useState(null)
  const [refErr, setRefErr] = useState('')
  const { list, deleted, subs, err: listErr, load } = useWeekData(token, null)
  const err = refErr || listErr

  const loadRefs = useCallback(async () => {
    const [s, m, p] = await Promise.all([
      supabase.rpc('svc_list', { p_token: token }),
      supabase.rpc('pay_staff', { p_token: token }),
      supabase.rpc('partner_list', { p_token: token }),
    ])
    if (s.error) return setRefErr(errText(s.error))
    setServices(s.data ?? []); setStaff(m.data ?? []); setPartners(p.data ?? [])
  }, [token])
  useEffect(() => { loadRefs() }, [loadRefs])

  async function del(i) {
    const reason = await askText(`Supprimer la ligne ${i.code} (${money(i.paid)}) ?\nLe chiffre d'affaires est retiré de la compta et des salaires. La ligne reste visible dans « Lignes supprimées ».`,
      { placeholder: 'Motif de la suppression (obligatoire)', ok: 'Supprimer', danger: true })
    if (!reason) return
    const { error } = await supabase.rpc('invoice_delete', { p_token: token, p_id: i.id, p_reason: reason })
    if (error) return notify(errText(error))
    load()
  }

  const subTotal = subs.reduce((a, x) => a + Number(x.amount), 0)
  const total = (list ?? []).reduce((a, i) => a + Number(i.paid), 0) + subTotal
  const rest = (list ?? []).reduce((a, i) => a + (i.done ? 0 : Number(i.remaining)), 0)

  return (
    <>
      <header className="page-title">
        <span className="kicker">Compta</span>
        <h1>Facturation</h1>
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
            <Mini accent icon={CurrencyDollar} label="Encaissé cette semaine" value={money(total)} hint={subTotal ? `dont ${money(subTotal)} d'abonnements` : null} />
            <Mini icon={Receipt} label="Factures" value={list?.length ?? '…'} />
            <Mini icon={Package} label="Soldes à encaisser" value={money(rest)} />
            <Mini icon={Handshake} label="Partenaires actifs" value={partners.filter((p) => p.active).length} />
          </div>
          <InvoiceLine token={token} services={services} staff={staff} partners={partners} onDone={load} />
          <FilteredInvoices list={list} onEdit={setEdit} onDelete={del} onHistory={setHist} />
          <SubsTable list={subs} />
          <DeletedTable list={deleted} onHistory={setHist} />
        </>
      )}
      {tab === 'arch' && <Archives token={token} />}
      {tab === 'svc' && <Services token={token} isBoss={isBoss} services={services} reload={loadRefs} />}
      {edit && <InvoiceEdit token={token} inv={edit} services={services} staff={staff} partners={partners} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load() }} />}
      {hist && <History inv={hist} onClose={() => setHist(null)} />}
    </>
  )
}
