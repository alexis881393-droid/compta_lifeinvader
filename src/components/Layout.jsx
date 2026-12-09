import { useEffect, useState } from 'react'
import { NavLink, Outlet, Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import Logo from './Logo'
import { PAGES, can } from '../lib/perms'



const today = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

export default function Layout() {
  const { token, profile, isBoss, signOut } = useAuth()
  // messages Life Contacts non lus (pastille sur l'onglet Chat)
  const [unread, setUnread] = useState(0)
  const canChat = can(profile, 'chat')
  useEffect(() => {
    if (!token || !canChat) return
    const tick = () => {
      if (document.visibilityState !== 'visible') return
      supabase.rpc('chat_unread', { p_token: token }).then(({ data, error }) => { if (!error) setUnread(data || 0) })
    }
    tick()
    const id = setInterval(tick, 10000)
    return () => clearInterval(id)
  }, [token, canChat])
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
                <small>{isBoss ? 'Direction' : profile?.grade || 'Rédaction'}</small>
              </span>
              <button className="btn small ghost" onClick={signOut}>Quitter</button>
            </span>
          </div>
        </div>
      </header>
      <nav className="sections" aria-label="Sections">
        <div className="sections-in">
          {PAGES.filter((n) => can(profile, n.key)).map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}>{n.label}{n.key === 'chat' && unread > 0 && <i className="nav-badge">{unread}</i>}</NavLink>
          ))}
          {isBoss && <NavLink to="/equipe" className="boss-link">Équipe</NavLink>}
          {isBoss && <NavLink to="/reglages" className="boss-link second">Réglages</NavLink>}
        </div>
      </nav>
      <main className="content">
        <Outlet />
      </main>
      <footer className="foot"><Logo size="sm" /> <span>Outil interne de la rédaction</span></footer>
    </div>
  )
}
