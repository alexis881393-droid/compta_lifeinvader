import { useCallback, useEffect, useState } from 'react'
import { Package, CheckCircle, Handshake, UsersThree, CurrencyDollar, Clock } from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { money } from '../lib/perms'
import { errText, fmtDay, fmtDayTime } from '../lib/compta'
import Mini from '../components/Mini'

function OrderCard({ o, token, onChange }) {
  const [busy, setBusy] = useState(false)
  async function setStatus(k) {
    if (k === o.status) return
    setBusy(true)
    const { error } = await supabase.rpc('order_set_status', { p_token: token, p_id: o.id, p_status: k })
    setBusy(false)
    if (error) return alert(errText(error))
    onChange()
  }
  async function complete() {
    const msg = o.remaining > 0
      ? `Valider la commande ${o.code} ?\n\nSolde à facturer maintenant : ${money(o.remaining)}.\nIl entre dans les salaires et la compta de la semaine.`
      : `Valider la commande ${o.code} ? (déjà entièrement payée)`
    if (!confirm(msg)) return
    setBusy(true)
    const { error } = await supabase.rpc('order_complete', { p_token: token, p_id: o.id })
    setBusy(false)
    if (error) return alert(errText(error))
    onChange()
  }
  const pct = o.statuses.length > 1 ? (o.status / (o.statuses.length - 1)) * 100 : 0
  return (
    <article className="order panel">
      <header className="order-head">
        <div>
          <b className="inv-code">{o.code}</b>
          <h3>{o.label}{o.qty > 1 ? ` ×${o.qty}` : ''}</h3>
          <p className="muted">
            {o.partner ? <><Handshake size={14} /> {o.partner}</> : o.client || 'Client non renseigné'}
            {' · '}{o.shared ? <><UsersThree size={14} /> Tout le monde</> : o.member}
            {' · '}commandé le {fmtDay(o.created_at)}
          </p>
        </div>
        <div className="order-money">
          <small>Reste à facturer</small>
          <strong className={o.remaining > 0 ? 'due' : ''}>{money(o.remaining)}</strong>
          <small>sur {money(o.total)} · {money(o.paid)} déjà encaissés</small>
        </div>
      </header>
      <div className="order-steps" style={{ '--p': `${pct}%`, '--n': o.statuses.length }}>
        <span className="order-rail"><i /></span>
        {o.statuses.map((st, k) => (
          <button key={k} className={`order-step${k <= o.status ? ' on' : ''}${k === o.status ? ' cur' : ''}`} onClick={() => setStatus(k)} disabled={busy}>
            <span className="dot" />{st}
          </button>
        ))}
      </div>
      <div className="row order-act">
        <button className="btn" onClick={complete} disabled={busy}><CheckCircle size={18} weight="fill" /> Valider la commande{o.remaining > 0 ? ` et facturer ${money(o.remaining)}` : ''}</button>
      </div>
    </article>
  )
}

export default function Orders() {
  const { token } = useAuth()
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const load = useCallback(() => supabase.rpc('order_list', { p_token: token }).then(({ data: d, error }) => {
    if (error) return setErr(errText(error))
    setData(d)
  }), [token])
  useEffect(() => { load() }, [load])
  const open = data?.open ?? []
  const due = open.reduce((a, o) => a + Number(o.remaining), 0)

  return (
    <>
      <header className="page-title">
        <span className="kicker">Compta</span>
        <h1>Suivi des commandes</h1>
        <p className="sub">Fais avancer chaque commande : le partenaire voit l'étape en direct sur son lien de suivi. À la validation, le solde restant entre dans les salaires et la compta de la semaine.</p>
      </header>
      {err && <p className="msg" style={{ marginBottom: 16 }}>{err}</p>}
      <div className="mini-grid">
        <Mini accent icon={Package} label="Commandes en cours" value={data ? open.length : '…'} />
        <Mini icon={CurrencyDollar} label="Soldes à facturer" value={money(due)} />
        <Mini icon={Clock} label="Avec un solde" value={open.filter((o) => o.remaining > 0).length} />
        <Mini icon={CheckCircle} label="Terminées récemment" value={data?.done?.length ?? '…'} />
      </div>
      {data && !open.length && <div className="empty"><strong>Aucune commande en cours</strong><p>Les services avec un suivi (vidéos, holodiffusions, encarts…) apparaissent ici dès qu'ils sont facturés.</p></div>}
      <div className="orders">{open.map((o) => <OrderCard key={`${o.id}-${o.status}`} o={o} token={token} onChange={load} />)}</div>
      {data?.done?.length > 0 && (
        <>
          <h2 className="sec-title">Terminées</h2>
          <div className="card table-card">
            <table>
              <thead><tr><th>Service</th><th>Partenaire / client</th><th>Total</th><th>Validée le</th></tr></thead>
              <tbody>
                {data.done.map((o) => (
                  <tr key={o.id}><td><b className="inv-code">{o.code}</b> {o.label}</td><td>{o.partner || o.client || '—'}</td><td>{money(o.total)}</td><td className="muted">{o.done_at ? fmtDayTime(o.done_at) : '—'}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  )
}
