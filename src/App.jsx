import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import Guard from './components/Guard'
import Tablet from './pages/Tablet'
import Settings from './pages/Settings'
import PublicApp from './public/PublicApp'
import { AuthProvider, useAuth } from './auth/AuthContext'
import { configured } from './lib/supabase'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Team from './pages/Team'
import Soon from './pages/Soon'
import Chat from './pages/Chat'
import Perks from './pages/Perks'
import Projects from './pages/Projects'
import ProjectView from './pages/ProjectView'
import Billing from './pages/Billing'
import Orders from './pages/Orders'
import Charges from './pages/Charges'
import Salaries from './pages/Salaries'
import Accounting from './pages/Accounting'
import Partners from './pages/Partners'
import PartnerPortal from './public/PartnerPortal'

function Gate() {
  const { session, profile, loading, isBoss, signOut } = useAuth()
  if (loading) return <div className="center-screen">Chargement…</div>
  if (!session) return <Login />
  if (!profile?.active)
    return (
      <div className="center-screen">
        <div className="card login">
          <h2>Compte en attente</h2>
          <p>Le patron doit activer ton accès. Reviens plus tard.</p>
          <button className="btn ghost" onClick={signOut}>Se déconnecter</button>
        </div>
      </div>
    )
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Guard k="accueil"><Dashboard /></Guard>} />
        <Route path="projets" element={<Guard k="projets"><Projects /></Guard>} />
        <Route path="projets/:id" element={<Guard k="projets"><ProjectView /></Guard>} />
        <Route path="tablette" element={<Guard k="tablette"><Tablet /></Guard>} />
        <Route path="chat" element={<Guard k="chat"><Chat /></Guard>} />
        <Route path="avantages" element={<Perks />} />
        <Route path="partenaires" element={<Guard k="partenaires"><Partners /></Guard>} />
        <Route path="facturation" element={<Guard k="facturation"><Billing /></Guard>} />
        <Route path="suivi" element={<Guard k="suivi"><Orders /></Guard>} />
        <Route path="charges" element={<Guard k="charges"><Charges /></Guard>} />
        <Route path="salaires" element={<Guard k="salaires"><Salaries /></Guard>} />
        <Route path="classement" element={<Guard k="classement"><Soon title="Classement" text="Chiffres et classement par employé." /></Guard>} />
        <Route path="comptabilite" element={<Guard k="comptabilite"><Accounting /></Guard>} />
        {isBoss && <Route path="equipe" element={<Team />} />}
        {isBoss && <Route path="reglages" element={<Settings />} />}
        <Route path="*" element={<Navigate to="/" />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  if (!configured)
    return (
      <div className="center-screen">
        <div className="card login">
          <h2>Configuration manquante</h2>
          <p>Ajoute <code>VITE_SUPABASE_URL</code> et <code>VITE_SUPABASE_ANON_KEY</code> (fichier <code>.env</code> en local, variables d'environnement sur Vercel).</p>
        </div>
      </div>
    )
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/public/*" element={<PublicApp />} />
        <Route path="/partenaire" element={<PartnerPortal />} />
        <Route path="*" element={<AuthProvider><Gate /></AuthProvider>} />
      </Routes>
    </BrowserRouter>
  )
}
