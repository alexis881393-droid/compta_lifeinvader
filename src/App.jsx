import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthContext'
import { configured } from './lib/supabase'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Team from './pages/Team'
import Soon from './pages/Soon'
import Projects from './pages/Projects'
import ProjectView from './pages/ProjectView'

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
        <Route index element={<Dashboard />} />
        <Route path="projets" element={<Projects />} />
        <Route path="projets/:id" element={<ProjectView />} />
        <Route path="tablette" element={<Soon title="Tablette publique" text="Gestion des abonnés publics et des médias publiés." />} />
        <Route path="chat" element={<Soon title="Chat équipe" text="Messagerie privée temps réel entre employés." />} />
        <Route path="facturation" element={<Soon title="Facturation" text="Saisie des factures du patron." />} />
        <Route path="salaires" element={<Soon title="Salaires" text="Calcul automatique selon tes règles." />} />
        <Route path="classement" element={<Soon title="Classement" text="Chiffres et classement par employé." />} />
        <Route path="comptabilite" element={<Soon title="Comptabilité" text="Bilan global de la semaine." />} />
        {isBoss && <Route path="equipe" element={<Team />} />}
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
      <AuthProvider>
        <Gate />
      </AuthProvider>
    </BrowserRouter>
  )
}
