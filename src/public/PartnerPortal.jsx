import { useEffect, useState } from 'react'
import { Handshake, Package, CheckCircle, SignOut, ArrowRight } from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'
import { money } from '../lib/perms'
import { errText, fmtDay } from '../lib/compta'

const KEY = 'li_partner_code'

function Steps({ i }) {
  const n = i.statuses.length
  return (
    <div className="pp-steps" style={{ '--p': `${n > 1 ? (i.status / (n - 1)) * 100 : 0}%`, '--n': n }}>
      <span className="order-rail"><i /></span>
      {i.statuses.map((s, k) => <span key={k} className={`order-step${k <= i.status ? ' on' : ''}${k === i.status ? ' cur' : ''}`}><span className="dot" />{s}</span>)}
    </div>
  )
}

export default function PartnerPortal() {
  const [code, setCode] = useState(() => localStorage.getItem(KEY) || '')
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function open(c) {
    setBusy(true); setErr('')
    const { data: d, error } = await supabase.rpc('partner_portal', { p_code: c })
    setBusy(false)
    if (error) { localStorage.removeItem(KEY); return setErr(errText(error)) }
    localStorage.setItem(KEY, c.trim().toUpperCase())
    setData(d)
  }
  useEffect(() => {
    document.title = 'Lifeinvader · Espace partenaire'
    const c = localStorage.getItem(KEY)
    if (!c) return
    open(c)
    const id = setInterval(() => document.visibilityState === 'visible' && open(c), 30000)
    return () => clearInterval(id)
  }, [])
  function quit() { localStorage.removeItem(KEY); setData(null); setCode('') }

  if (!data) {
    return (
      <div className="pp">
        <form className="pp-login panel" onSubmit={(e) => { e.preventDefault(); open(code) }}>
          <img src="/brand/li-logo.png" alt="Lifeinvader" className="pp-logo" />
          <h1>Espace partenaire</h1>
          <p className="sub">Entre le code fourni par Lifeinvader pour suivre tes factures et l'avancement de tes commandes.</p>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="XXXXXX" maxLength={6} autoFocus required />
          {err && <p className="msg">{err}</p>}
          <button className="btn" disabled={busy}>Accéder à mon espace <ArrowRight size={18} weight="bold" /></button>
        </form>
      </div>
    )
  }

  const inv = data.invoices ?? []
  const open_ = inv.filter((i) => !i.done)
  // payee = reglee en entier, meme si la commande est encore en cours de realisation
  const paid = inv.filter((i) => Number(i.remaining) <= 0)
  const due = inv.reduce((a, i) => a + Math.max(0, Number(i.remaining)), 0)
  return (
    <div className="pp">
      <div className="pp-wrap">
        <header className="pp-head">
          <img src="/brand/li-logo.png" alt="Lifeinvader" className="pp-logo sm" />
          <div><small>Espace partenaire</small><h1>{data.name}</h1></div>
          <button className="btn small ghost" onClick={quit}><SignOut size={16} /> Quitter</button>
        </header>
        <div className="mini-grid">
          <div className="mini accent"><span className="tile"><Handshake size={20} weight="duotone" /></span><div><small>Ta réduction</small><strong>{data.discount} %</strong></div></div>
          <div className="mini"><span className="tile"><Package size={20} weight="duotone" /></span><div><small>Commandes en cours</small><strong>{open_.length}</strong></div></div>
          <div className="mini"><span className="tile"><Package size={20} weight="duotone" /></span><div><small>Reste à régler</small><strong>{money(due)}</strong></div></div>
          <div className="mini"><span className="tile"><CheckCircle size={20} weight="duotone" /></span><div><small>Factures payées</small><strong>{paid.length}</strong></div></div>
        </div>
        <h2 className="sec-title">En cours</h2>
        {!open_.length && <p className="muted">Aucune commande en cours.</p>}
        <div className="orders">
          {open_.map((i) => (
            <article key={i.id} className="order panel">
              <header className="order-head">
                <div><b className="inv-code">{i.code}</b><h3>{i.label}{i.qty > 1 ? ` ×${i.qty}` : ''}</h3><p className="muted">Commandé le {fmtDay(i.created_at)}</p></div>
                {Number(i.remaining) > 0
                  ? <div className="order-money"><small>Reste à régler</small><strong className="due">{money(i.remaining)}</strong><small>sur {money(i.total)}</small></div>
                  : <div className="order-money"><span className="tag ok"><CheckCircle size={13} weight="fill" /> Payée</span><strong>{money(i.total)}</strong></div>}
              </header>
              <Steps i={i} />
            </article>
          ))}
        </div>
        <h2 className="sec-title">Factures payées</h2>
        {!paid.length ? <p className="muted">Aucune facture pour l'instant.</p> : (
          <div className="card table-card">
            <table>
              <thead><tr><th>Service</th><th>Date</th><th>Prix catalogue</th><th>Payé</th><th>Commande</th></tr></thead>
              <tbody>{paid.map((i) => <tr key={i.id}><td><b className="inv-code">{i.code}</b> {i.label}{i.qty > 1 ? ` ×${i.qty}` : ''}</td><td className="muted">{fmtDay(i.created_at)}</td><td className="muted">{money(i.base)}</td><td><b>{money(i.total)}</b></td><td>{i.done || !i.statuses?.length ? <span className="tag ok">Livrée</span> : <span className="tag wait">{i.statuses[i.status]}</span>}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
