import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

function Stat({ label, value, hint }) {
  return (
    <div className="card stat">
      <span>{label}</span>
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
        count(supabase.from('subscribers').select('*', { count: 'exact', head: true })),
        count(supabase.from('subscribers').select('*', { count: 'exact', head: true }).eq('active', true)),
        count(supabase.from('influencers').select('*', { count: 'exact', head: true })),
        count(supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('active', true)),
        supabase.from('influencers').select('followers').then((r) => (r.data ?? []).reduce((a, b) => a + b.followers, 0)),
      ])
      setS({ subs, subsActive, infl, staff, followers })
    }
    load()
  }, [])

  return (
    <>
      <h1>Tableau de bord</h1>
      <p className="sub">Vue globale de l'entreprise</p>
      {!s ? (
        <p>Chargement…</p>
      ) : (
        <div className="grid">
          <Stat label="Abonnés (comptes)" value={s.subs} hint={`${s.subsActive} actifs`} />
          <Stat label="Influenceurs" value={s.infl} hint={`${s.followers.toLocaleString('fr-FR')} followers cumulés`} />
          <Stat label="Employés actifs" value={s.staff} />
          <Stat label="Chiffre d'affaires semaine" value="— $" hint="Dispo avec la facturation" />
        </div>
      )}
    </>
  )
}
