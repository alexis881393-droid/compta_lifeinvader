import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { ask, notify } from '../lib/dialog'

export default function Team() {
  const { token, profile } = useAuth()
  const [rows, setRows] = useState([])
  const [grades, setGrades] = useState([])

  const load = async () => {
    const cols = 'id, username, full_name, role, active, created_at, grade_id'
    let r = await supabase.from('members').select(`${cols}, is_admin`).order('created_at')
    if (r.error) r = await supabase.from('members').select(cols).order('created_at')
    setRows(r.data ?? [])
  }
  useEffect(() => {
    load()
    supabase.rpc('grade_list', { p_token: token }).then(({ data }) => setGrades(data ?? []))
  }, [token])

  async function setGrade(p, value) {
    await supabase.rpc('member_set_grade', { p_token: token, p_member: p.id, p_grade: value ? Number(value) : null })
    load()
  }

  const roleOf = (p) => (p.is_admin ? 'admin' : p.role)

  async function patch(p, values) {
    const { error } = await supabase.rpc('team_set', {
      p_token: token,
      p_member: p.id,
      p_active: values.active ?? p.active,
      p_role: values.role ?? roleOf(p),
    })
    if (error) notify(error.message.includes('role') || error.message.includes('check') ? 'Installe d’abord supabase/admin.sql dans Supabase (SQL Editor).' : `Modification impossible : ${error.message}`)
    load()
  }

  async function remove(p) {
    const name = p.full_name || p.username
    if (!await ask(`Supprimer définitivement le compte de ${name} (@${p.username}) ?

Ses projets, publications et encaissements restent enregistrés. Cette action est irréversible.`)) return
    const { error } = await supabase.rpc('team_delete', { p_token: token, p_member: p.id })
    if (error) {
      notify(error.message.includes('team_delete') ? 'Installe d’abord supabase/equipe.sql dans Supabase (SQL Editor).' : `Suppression impossible : ${error.message}`)
      return
    }
    load()
  }

  return (
    <>
      <header className="page-title">
        <span className="kicker">Direction</span>
        <h1>Équipe et accès</h1>
      </header>
      <div className="card">
        <table>
          <thead>
            <tr><th>Nom</th><th>Pseudo</th><th>Rôle</th><th>Grade</th><th>Statut</th><th /></tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td>{p.full_name || '—'}</td>
                <td>{p.username}</td>
                <td>{p.is_admin ? <span className="tag admin">Admin</span> : p.role === 'boss' ? 'Patron' : 'Employé'}</td>
                <td>
                  {p.role === 'boss' ? <span className="sub-inline">Tous les accès</span> : (
                    <select value={p.grade_id ?? ''} onChange={(e) => setGrade(p, e.target.value)} aria-label="Grade">
                      <option value="">Sans grade</option>
                      {grades.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                    </select>
                  )}
                </td>
                <td><span className={p.active ? 'tag ok' : 'tag wait'}>{p.active ? 'Actif' : 'En attente'}</span></td>
                <td className="actions">
                  {p.id === profile.id && (
                    <button className="btn small ghost" onClick={() => patch(p, { role: p.is_admin ? 'boss' : 'admin' })}>
                      {p.is_admin ? 'Repasser patron salarié' : 'Passer admin (hors salaires)'}
                    </button>
                  )}
                  {p.id !== profile.id && (
                    <>
                      <button className="btn small" onClick={() => patch(p, { active: !p.active })}>
                        {p.active ? 'Désactiver' : 'Activer'}
                      </button>
                      {roleOf(p) === 'employee' ? (
                        <>
                          <button className="btn small ghost" onClick={() => patch(p, { role: 'boss' })}>Nommer patron</button>
                          <button className="btn small ghost" onClick={() => patch(p, { role: 'admin' })}>Nommer admin</button>
                        </>
                      ) : (
                        <button className="btn small ghost" onClick={() => patch(p, { role: 'employee' })}>Rétrograder</button>
                      )}
                      <button className="btn small danger" onClick={() => remove(p)}>Supprimer</button>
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
