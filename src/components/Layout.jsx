import { NavLink, Outlet, Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'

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
        <div className="dateline">
          <span>{today}</span>
          <span className="who">
            {profile?.full_name || profile?.username} · {isBoss ? 'Direction' : 'Rédaction'}
            <button className="link-btn" onClick={signOut}>Quitter</button>
          </span>
        </div>
        <Link to="/" className="wordmark" aria-label="Life Invader, accueil">
          Life<em>Invader</em>
        </Link>
        <div className="rule" />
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
      <footer className="foot">Life Invader · Outil interne de la rédaction</footer>
    </div>
  )
}
