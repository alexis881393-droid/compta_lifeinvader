import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

const fmt = (n) => n.toLocaleString('fr-FR')

function Figure({ label, value, hint, lead }) {
  return (
    <div className={`figure${lead ? ' lead' : ''}`}>
      <span className="figure-label">{label}</span>
      <strong>{value}</strong>
      {hint && <small>{hint}</small>}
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
        <p className="sub">Vue d'ensemble de Life Invader, mise à jour à chaque ouverture.</p>
      </header>
      <section className="figures" aria-busy={!s}>
        {!s ? (
          <>
            <div className="figure lead skeleton" /><div className="figure skeleton" /><div className="figure skeleton" /><div className="figure skeleton" />
          </>
        ) : (
          <>
            <Figure lead label="Abonnés" value={fmt(s.subs)} hint={`${fmt(s.subsActive)} accès actifs`} />
            <Figure label="Influenceurs" value={fmt(s.infl)} hint={`${fmt(s.followers)} followers cumulés`} />
            <Figure label="Employés actifs" value={fmt(s.staff)} hint="Comptes validés par la direction" />
            <Figure label="Chiffre d'affaires de la semaine" value="— $" hint="Disponible avec la facturation" />
          </>
        )}
      </section>
    </>
  )
}
