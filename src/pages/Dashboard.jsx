import { useEffect, useState } from 'react'
import { Newspaper, MegaphoneSimple, IdentificationBadge, CurrencyDollar } from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'
import CountUp from '../components/CountUp'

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
  const [s, setS] = useState(null)

  useEffect(() => {
    async function load() {
      const count = (q) => q.then((r) => r.count ?? 0)
      const [subs, subsActive, infl, staff, followers] = await Promise.all([
        count(supabase.from('subscribers').select('id', { count: 'exact', head: true })),
        count(supabase.from('subscribers').select('id', { count: 'exact', head: true }).eq('active', true)),
        count(supabase.from('influencers').select('id', { count: 'exact', head: true })),
        count(supabase.from('members').select('id', { count: 'exact', head: true }).eq('active', true)),
        supabase.from('influencers').select('followers').then((r) => (r.data ?? []).reduce((a, b) => a + b.followers, 0)),
      ])
      setS({ subs, subsActive, infl, staff, followers })
    }
    load()
  }, [])

  return (
    <>
      <header className="page-title">
        <span className="kicker">À la une</span>
        <h1>Les chiffres de l'entreprise</h1>
        <p className="sub">Vue d'ensemble de Lifeinvader, mise à jour à chaque ouverture.</p>
      </header>
      <section className="figures" aria-busy={!s}>
        {!s ? (
          <>
            <div className="figure lead skeleton" /><div className="figure skeleton" /><div className="figure skeleton" /><div className="figure wide skeleton" />
          </>
        ) : (
          <>
            <Figure className="lead" icon={Newspaper} label="Abonnés" value={s.subs} hint={`${fmt(s.subsActive)} accès actifs sur la tablette`} />
            <Figure icon={MegaphoneSimple} label="Influenceurs" value={s.infl} hint={`${fmt(s.followers)} followers cumulés`} delay={80} />
            <Figure icon={IdentificationBadge} label="Employés actifs" value={s.staff} hint="Comptes validés par la direction" delay={160} />
            <Figure className="wide" icon={CurrencyDollar} label="Chiffre d'affaires de la semaine" value="- $" hint="Disponible dès que la facturation sera en place" delay={240} />
          </>
        )}
      </section>
    </>
  )
}
