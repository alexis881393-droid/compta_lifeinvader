import { useEffect, useState } from 'react'
import { Newspaper, MegaphoneSimple, IdentificationBadge, CurrencyDollar, ChartLineUp, Wallet } from '@phosphor-icons/react'
import { useLive } from '../lib/live'
import { supabase } from '../lib/supabase'
import CountUp from '../components/CountUp'
import { useAuth } from '../auth/AuthContext'
import { money } from '../lib/perms'

const fmt = (n) => n.toLocaleString('fr-FR')

function Figure({ label, value, hint, icon: Ico, className = '', delay = 0 }) {
  return (
    <div className={`figure spot reveal ${className}`} style={{ '--d': `${delay}ms` }}>
      <div className="core">
        <div className="figure-top">
          <span className="figure-label">{label}</span>
          <span className="tile"><Ico size={20} weight="duotone" /></span>
        </div>
        <strong>{typeof value === 'number' ? <CountUp value={value} /> : value}</strong>
        {hint && <small>{hint}</small>}
      </div>
    </div>
  )
}

export default function Dashboard() {
  const { token } = useAuth()
  const [s, setS] = useState(null)
  const [me, setMe] = useState(null)
  const [tick, setTick] = useState(null)

  useEffect(() => {
    async function load() {
      const count = (q) => q.then((r) => r.count ?? 0)
      const [st, infl, staff, followers] = await Promise.all([
        supabase.rpc('dashboard_stats', { p_token: token }).then((r) => r.data ?? {}),
        count(supabase.from('influencers').select('id', { count: 'exact', head: true })),
        count(supabase.from('members').select('id', { count: 'exact', head: true }).eq('active', true)),
        supabase.from('influencers').select('followers').then((r) => (r.data ?? []).reduce((a, b) => a + b.followers, 0)),
      ])
      const subs = st.subs_total ?? 0
      const subsActive = st.subs_active ?? 0
      const pending = st.subs_pending ?? 0
      const week = st.week_revenue ?? 0
      setS({ subs, subsActive, pending, week, infl, staff, followers })
    }
    const all = () => Promise.all([load(), supabase.rpc('my_week', { p_token: token }).then(({ data, error }) => setMe(error ? false : data))])
    all()
    setTick(() => all)
  }, [token])
  useLive(tick ?? (() => {}), 10000, !!tick)

  return (
    <>
      <header className="page-title">
        <span className="kicker">À la une</span>
        <h1>Les chiffres de l'entreprise</h1>
      </header>
      <section className={`figures dash${me === false ? ' no-me' : ''}`} aria-busy={!s}>
        {!s ? (
          <>
            <div className="figure lead skeleton" /><div className="figure skeleton" /><div className="figure skeleton" /><div className="figure skeleton" /><div className="figure wide skeleton" /><div className="figure skeleton" />
          </>
        ) : (
          <>
            <Figure className="lead" icon={Newspaper} label="Abonnés actifs" value={s.subsActive} hint={`${fmt(s.subs)} comptes sur la tablette, ${fmt(s.pending)} en attente de paiement`} />
            <Figure icon={MegaphoneSimple} label="Influenceurs" value={s.infl} hint={`${fmt(s.followers)} followers cumulés`} delay={80} />
            <Figure icon={IdentificationBadge} label="Employés actifs" value={s.staff} hint="Comptes validés par la direction" delay={160} />
            {me && (
              <Figure className="me-ca" icon={ChartLineUp} label="Mon chiffre d'affaires" value={<><CountUp value={Math.round(Number(me.ca))} /> $</>} delay={240}
                hint={`${me.lines} ligne${me.lines > 1 ? 's' : ''} de facturation cette semaine`} />
            )}
            {me === null && <div className="figure skeleton" />}
            <Figure className="wide" icon={CurrencyDollar} label="Abonnements encaissés cette semaine" value={money(s.week)} delay={320} />
            {me && (
              <Figure className="me-pay" icon={Wallet} label="Mon salaire" value={me.salaried ? <><CountUp value={Math.round(Number(me.prime))} /> $</> : '—'} delay={400}
                hint={!me.salaried ? 'Compte hors salaires'
                  : me.blocked && Number(me.prime_theory) > 0 ? `Prime bloquée, entreprise pas encore en bénéfice (${money(me.prime_theory)} possibles)`
                  : Number(me.prime) < Number(me.prime_theory) ? `Prime de ${me.pct} % réduite (${money(me.prime_theory)} possibles)`
                  : `Prime de ${me.pct} % sur ton CA, provisoire`} />
            )}
            {me === null && <div className="figure skeleton" />}
          </>
        )}
      </section>
    </>
  )
}
