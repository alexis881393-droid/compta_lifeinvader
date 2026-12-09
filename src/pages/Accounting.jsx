import { useCallback, useEffect, useState } from 'react'
import { Scales, LockSimple, Warning, TrendUp, TrendDown, Buildings } from '@phosphor-icons/react'
import { useLive } from '../lib/live'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { money } from '../lib/perms'
import { errText, fmtDayTime } from '../lib/compta'
import { WeekPicker, InvoiceTable, SubsTable } from './Billing'
import { ask, notify } from '../lib/dialog'

function Line({ label, value, sign, strong, hint, tone }) {
  return (
    <div className={`cg-line${strong ? ' strong' : ''}${tone ? ` ${tone}` : ''}`}>
      <span>{label}{hint && <small>{hint}</small>}</span>
      <b>{sign}{money(Math.abs(Number(value)))}{Number(value) < 0 && !sign ? ' (négatif)' : ''}</b>
    </div>
  )
}

export default function Accounting() {
  const { token, isBoss } = useAuth()
  const [week, setWeek] = useState(null)
  const [c, setC] = useState(null)
  const [inv, setInv] = useState(null)
  const [subs, setSubs] = useState([])
  const [err, setErr] = useState('')
  const [k, setK] = useState(0)
  const load = useCallback(async () => {
    setErr('')
    const [r, i, a] = await Promise.all([
      supabase.rpc('compta_get', { p_token: token, p_week: week }),
      supabase.rpc('invoice_list', { p_token: token, p_week: week }),
      supabase.rpc('sub_week_list', { p_token: token, p_week: week }),
    ])
    if (r.error) return setErr(errText(r.error))
    setC(r.data); setInv(i.data ?? []); setSubs(a.data ?? [])
  }, [token, week])
  useEffect(() => { load() }, [load])
  useLive(load, 8000, week === null)

  async function close() {
    if (!await ask(`Clôturer la semaine ?\n\nCA ${money(c.ca)} · résultat ${money(c.net)} · Trivium ${money(c.trivium)}.\n\nLes factures, charges et abonnements de la semaine passent en archive et une nouvelle semaine commence. Cette action est définitive.`)) return
    const { data, error } = await supabase.rpc('compta_close', { p_token: token })
    if (error) return notify(errText(error))
    setK((x) => x + 1)
    setWeek(data)
  }

  const positive = c && Number(c.result) > 0
  return (
    <>
      <header className="page-title">
        <span className="kicker">Compta</span>
        <h1>Comptabilité globale</h1>
      </header>
      {err && <p className="msg" style={{ marginBottom: 16 }}>{err}</p>}
      <div className="filters">
        <WeekPicker key={k} token={token} value={week} onChange={setWeek} />
        {isBoss && week === null && c && <button className="btn" onClick={close}><LockSimple size={18} weight="fill" /> Valider la compta de la semaine</button>}
        {c && !c.open && <span className="muted">Clôturée le {fmtDayTime(c.closed_at)}</span>}
      </div>
      {c && (
        <div className="cg">
          <section className="panel cg-sheet">
            <Line label="Chiffre d'affaires" value={c.ca} strong hint={`Factures ${money(c.ca_invoices)} · abonnements tablette ${money(c.ca_subs)}`} />
            {Number(c.fixed) > 0 && <Line label="Salaires fixes" value={c.fixed} sign="− " />}
            <Line label="Charges" value={c.charges} sign="− " />
            <Line label="Résultat avant primes" value={c.result} strong tone={positive ? 'up' : 'down'} />
            <Line label="Primes des employés" value={c.primes} sign="− "
              hint={!positive ? `Bloquées : pas de bénéfice (${money(c.primes_theory)} possibles)` : c.primes_capped ? `Réduites pour ne pas passer en négatif (${money(c.primes_theory)} possibles)` : null} />
            <Line label="Résultat net" value={c.net} strong tone={Number(c.net) >= 0 ? 'up' : 'down'} />
            <Line label="Trivium Capital Group (50 %)" value={c.trivium} sign="− " />
            <Line label="Reste pour le Life" value={c.life} strong tone={Number(c.life) >= 0 ? 'up' : 'down'} />
          </section>
          <aside className="cg-side">
            <div className={`cg-verdict ${positive ? 'up' : 'down'}`}>
              {positive ? <TrendUp size={30} weight="bold" /> : <TrendDown size={30} weight="bold" />}
              <div><small>{positive ? 'Entreprise en bénéfice' : 'Entreprise en perte'}</small><strong>{money(c.result)}</strong></div>
            </div>
            <div className="cg-split">
              <div><Buildings size={20} /><small>Trivium Capital Group</small><strong>{money(c.trivium)}</strong></div>
              <div><Scales size={20} /><small>Lifeinvader</small><strong>{money(c.life)}</strong></div>
            </div>
            {!positive && <p className="alert bad"><Warning size={18} weight="fill" /> Pas de primes tant que le résultat n'est pas positif.</p>}
          </aside>
        </div>
      )}
      <h2 className="sec-title">Factures de la semaine</h2>
      <InvoiceTable list={inv} />
      <SubsTable list={subs} />
    </>
  )
}
