// Pages internes et cle de permission associee (gerees par grade dans Reglages)
export const PAGES = [
  { key: 'accueil', to: '/', label: 'À la une', end: true },
  { key: 'projets', to: '/projets', label: 'Projets' },
  { key: 'chat', to: '/chat', label: 'Chat' },
  { key: 'avantages', to: '/avantages', label: 'Avantages', all: true },
  { key: 'classement', to: '/classement', label: 'Classement' },
  { key: 'tablette', to: '/tablette', label: 'Tablette publique' },
  { key: 'partenaires', to: '/partenaires', label: 'Partenaires' },
  { key: 'facturation', to: '/facturation', label: 'Facturation' },
  { key: 'suivi', to: '/suivi', label: 'Suivi commandes' },
  { key: 'charges', to: '/charges', label: 'Charges' },
  { key: 'salaires', to: '/salaires', label: 'Salaires' },
  { key: 'comptabilite', to: '/comptabilite', label: 'Comptabilité' },
]

export const DEFAULT_PERMS = ['accueil', 'projets', 'chat']

export const permsOf = (profile) => profile?.perms ?? PAGES.map((p) => p.key)
// pages ouvertes a tous les employes actifs (hors grades)
const OPEN = PAGES.filter((p) => p.all).map((p) => p.key)
export const can = (profile, key) => profile?.role === 'boss' || OPEN.includes(key) || permsOf(profile).includes(key)

export const money = (n) => `${Number(n || 0).toLocaleString('fr-FR')} $`
