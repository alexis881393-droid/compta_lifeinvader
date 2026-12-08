import { useAuth } from '../auth/AuthContext'
import { can } from '../lib/perms'

export default function Guard({ k, children }) {
  const { profile } = useAuth()
  if (can(profile, k)) return children
  return (
    <div className="empty">
      <strong>Accès réservé</strong>
      <p>Ton grade ne donne pas accès à cette page. Demande à la direction si tu en as besoin.</p>
    </div>
  )
}
