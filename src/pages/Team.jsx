import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'

export default function Team() {
  const { token, profile } = useAuth()
  const [rows, setRows] = useState([])

  const load = () =>
    supabase.from('members').select('id, username, full_name, role, active, created_at').order('created_at').then((r) => setRows(r.data ?? []))
  useEffect(() => { load() }, [])

  async function patch(p, values) {
    await supabase.rpc('team_set', {
      p_token: token,
      p_member: p.id,
      p_active: values.active ?? p.active,
      p_role: values.role ?? p.role,
    })
    load()
  }

  return (
    <>
      <header className="page-title">
        <span className="kicker">Direction</span>
        <h1>Équipe et accès</h1>
        <p className="sub">Active les nouveaux comptes et choisis leur rôle.</p>
      </header>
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
                  {p.id !== profile.id && (
                    <>
                      <button className="btn small" onClick={() => patch(p, { active: !p.active })}>
                        {p.active ? 'Désactiver' : 'Activer'}
                      </button>
                      <button className="btn small ghost" onClick={() => patch(p, { role: p.role === 'boss' ? 'employee' : 'boss' })}>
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
