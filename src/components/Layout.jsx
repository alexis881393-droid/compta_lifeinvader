import { NavLink, Outlet, Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import Logo from './Logo'

const NAV = [
  { to: '/', label: 'À la une', end: true },
  { to: '/projets', label: 'Projets' },
  { to: '/tablette', label: 'Tablette publique' },
  { to: '/chat', label: 'Chat' },
  { to: '/facturation', label: 'Facturation' },
  { to: '/salaires', label: 'Salaires' },
  { to: '/classement', label: 'Classement' },
  { to: '/comptabilite', label: 'Comptabilité' },
]

const today = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

export default function Layout() {
  const { profile, isBoss, signOut } = useAuth()
  return (
    <div className="paper">
      <header className="masthead">
        <div className="mast-row">
          <Link to="/" className="mast-logo" aria-label="Lifeinvader, accueil">
            <Logo size="lg" />
            <span className="tagline">It's not news, it's your life!</span>
          </Link>
          <div className="mast-meta">
            <span className="date">{today}</span>
            <span className="who">
              <span className="avatar">{(profile?.full_name || profile?.username || '?').charAt(0)}</span>
              <span>
                <strong>{profile?.full_name || profile?.username}</strong>
                <small>{isBoss ? 'Direction' : 'Rédaction'}</small>
              </span>
              <button className="btn small ghost" onClick={signOut}>Quitter</button>
            </span>
          </div>
        </div>
      </header>
      <nav className="sections" aria-label="Sections">
        <div className="sections-in">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}>{n.label}</NavLink>
          ))}
          {isBoss && <NavLink to="/equipe" className="boss-link">Équipe et accès</NavLink>}
        </div>
      </nav>
      <main className="content">
        <Outlet />
      </main>
      <footer className="foot"><Logo size="sm" /> <span>Outil interne de la rédaction</span></footer>
    </div>
  )
}
