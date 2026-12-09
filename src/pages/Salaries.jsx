import { useCallback, useEffect, useState } from 'react'
import { Coins, Warning, CheckCircle, UsersThree, Check } from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { money } from '../lib/perms'
import { PAY_GRID, gridOf, errText } from '../lib/compta'
import Mini from '../components/Mini'
import { WeekPicker } from './Billing'

function ScoreCell({ m, token, onSaved }) {
  const [v, setV] = useState(String(m.social_score ?? 0))
  const [ok, setOk] = useState(false)
  async function save(salaried = m.salaried) {
    const { error } = await supabase.rpc('pay_set', { p_token: token, p_member: m.id, p_score: Number(v) || 0, p_salaried: salaried })
    if (error) return alert(errText(error))
    setOk(true); setTimeout(() => setOk(false), 1200)
    onSaved()
  }
  return (
    <div className="score-cell">
      <input type="number" min="0" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => Number(v) !== Number(m.social_score) && save()} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} aria-label="Score social" />
      {ok && <Check size={16} className="ok-ico" />}
      <label className="check" title="Compté dans les salaires et dans le partage « Tout le monde »">
        <input type="checkbox" checked={m.salaried} onChange={(e) => save(e.target.checked)} /> Salarié
      </label>
    </div>
  )
}

export default function Salaries() {
  const { token, isBoss } = useAuth()
  const [week, setWeek] = useState(null)
  const [c, setC] = useState(null)
  const [staff, setStaff] = useState([])
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    const [r, s] = await Promise.all([
      supabase.rpc('compta_get', { p_token: token, p_week: week }),
      supabase.rpc('pay_staff', { p_token: token }),
    ])
    if (r.error) return setErr(errText(r.error))
    setC(r.data); setStaff(s.data ?? [])
  }, [token, week])
  useEffect(() => { load() }, [load])

  const rows = c?.staff ?? []
  const byId = Object.fromEntries(staff.map((m) => [m.id, m]))
  const others = week === null ? staff.filter((m) => !m.salaried) : []
  const blocked = c && Number(c.result) <= 0
  const total = rows.reduce((a, r) => a + Number(r.total), 0)

  return (
    <>
      <header className="page-title">
        <span className="kicker">Compta</span>
        <h1>Salaires</h1>
        <p className="sub">Salaire fixe selon le score social, plus une prime sur le chiffre d'affaires de chaque employé. Les primes ne sont versées que si l'entreprise est en bénéfice, et jamais au point de la mettre en négatif.</p>
      </header>
      {err && <p className="msg" style={{ marginBottom: 16 }}>{err}</p>}
      <div className="filters"><WeekPicker token={token} value={week} onChange={setWeek} /></div>
      {c && (
        <>
          <div className="mini-grid">
            <Mini accent icon={Coins} label="Total à verser" value={money(total)} />
            <Mini icon={UsersThree} label="Salaires fixes" value={money(c.fixed)} />
            <Mini icon={Coins} label="Primes versées" value={money(c.primes)} hint={Number(c.primes_theory) > Number(c.primes) ? `sur ${money(c.primes_theory)} possibles` : null} />
            <Mini icon={blocked ? Warning : CheckCircle} label="Résultat avant primes" value={money(c.result)} />
          </div>
          {blocked && Number(c.primes_theory) > 0 && <div className="alert bad"><Warning size={20} weight="fill" /> L'entreprise n'est pas en bénéfice : les primes ({money(c.primes_theory)}) sont bloquées cette semaine.</div>}
          {!blocked && c.primes_capped && <div className="alert wait"><Warning size={20} weight="fill" /> Primes réduites à {Math.round((Number(c.primes) / Number(c.primes_theory)) * 100)} % pour que le Life ne passe pas en négatif.</div>}
          <div className="card table-card">
            <table className="pay-table">
              <thead><tr><th>Employé</th><th>Score social</th><th>Tranche</th><th>Salaire fixe</th><th>CA de la semaine</th><th>Prime</th><th>Total</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td><b>{r.name}</b></td>
                    <td>{isBoss && week === null && byId[r.id] ? <ScoreCell m={byId[r.id]} token={token} onSaved={load} /> : `${Number(r.score).toLocaleString('fr-FR')} SC`}</td>
                    <td className="muted">{gridOf(r.score)?.label}</td>
                    <td>{money(r.base)}</td>
                    <td>{money(r.ca)}</td>
                    <td>{money(r.prime)}<small className="muted"> ({r.pct} %{Number(r.prime) < Number(r.prime_theory) ? ` sur ${money(r.prime_theory)}` : ''})</small></td>
                    <td><b>{money(r.total)}</b></td>
                  </tr>
                ))}
                {others.map((m) => (
                  <tr key={m.id} className="dim">
                    <td>{m.name}</td>
                    <td>{isBoss ? <ScoreCell m={m} token={token} onSaved={load} /> : '—'}</td>
                    <td colSpan={5} className="muted">Non salarié : pas de salaire ni de part du CA partagé</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <h2 className="sec-title">Grille</h2>
      <div className="card table-card">
        <table>
          <thead><tr><th>Score social</th><th>Salaire fixe</th><th>Prime sur le CA</th></tr></thead>
          <tbody>{PAY_GRID.map((g) => <tr key={g.label}><td>{g.label}</td><td>{money(g.base)}</td><td>{g.pct} %</td></tr>)}</tbody>
        </table>
      </div>
    </>
  )
}
