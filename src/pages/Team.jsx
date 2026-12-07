import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'

export default function Team() {
  const { session } = useAuth()
  const [rows, setRows] = useState([])

  const load = () =>
    supabase.from('profiles').select('*').order('created_at').then((r) => setRows(r.data ?? []))
  useEffect(() => { load() }, [])

  async function patch(id, values) {
    await supabase.from('profiles').update(values).eq('id', id)
    load()
  }

  return (
    <>
      <h1>Équipe &amp; accès</h1>
      <p className="sub">Active les nouveaux comptes et choisis leur rôle.</p>
      <div className="card">
        <table>
          <thead>
            <tr><th>Nom</th><th>Pseudo</th><th>Rôle</th><th>Statut</th><th /></tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td>{p.full_name || '—'}</td>
                <td>{p.username}</td>
                <td>{p.role === 'boss' ? 'Patron' : 'Employé'}</td>
                <td><span className={p.active ? 'tag ok' : 'tag wait'}>{p.active ? 'Actif' : 'En attente'}</span></td>
                <td className="actions">
                  {p.id !== session.user.id && (
                    <>
                      <button className="btn small" onClick={() => patch(p.id, { active: !p.active })}>
                        {p.active ? 'Désactiver' : 'Activer'}
                      </button>
                      <button className="btn small ghost" onClick={() => patch(p.id, { role: p.role === 'boss' ? 'employee' : 'boss' })}>
                        {p.role === 'boss' ? 'Rétrograder' : 'Nommer patron'}
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
