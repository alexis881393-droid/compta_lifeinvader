import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'

const NAV = [
  { to: '/', label: 'Tableau de bord', end: true },
  { to: '/projets', label: 'Projets' },
  { to: '/tablette', label: 'Tablette publique' },
  { to: '/chat', label: 'Chat équipe' },
  { to: '/facturation', label: 'Facturation' },
  { to: '/salaires', label: 'Salaires' },
  { to: '/classement', label: 'Classement' },
  { to: '/comptabilite', label: 'Comptabilité' },
]

export default function Layout() {
  const { profile, isBoss, signOut } = useAuth()
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-dot" /> LIFE<b>INVADER</b>
          <small>MDT interne</small>
        </div>
        <nav>
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}>
              {n.label}
            </NavLink>
          ))}
          {isBoss && (
            <>
              <div className="nav-sep">Direction</div>
              <NavLink to="/equipe">Équipe &amp; accès</NavLink>
            </>
          )}
        </nav>
        <div className="me">
          <div>
            <strong>{profile?.full_name || profile?.username}</strong>
            <span>{isBoss ? 'Patron' : 'Employé'}</span>
          </div>
          <button className="btn ghost" onClick={signOut}>Quitter</button>
        </div>
      </aside>
      <main className="content">
        <Outlet />
      </main>
    </div>
  )
}
