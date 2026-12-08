// Pages internes et cle de permission associee (gerees par grade dans Reglages)
export const PAGES = [
  { key: 'accueil', to: '/', label: 'À la une', end: true },
  { key: 'projets', to: '/projets', label: 'Projets' },
  { key: 'tablette', to: '/tablette', label: 'Tablette publique' },
  { key: 'chat', to: '/chat', label: 'Chat' },
  { key: 'facturation', to: '/facturation', label: 'Facturation' },
  { key: 'salaires', to: '/salaires', label: 'Salaires' },
  { key: 'classement', to: '/classement', label: 'Classement' },
  { key: 'comptabilite', to: '/comptabilite', label: 'Comptabilité' },
]

export const DEFAULT_PERMS = ['accueil', 'projets', 'chat']

export const permsOf = (profile) => profile?.perms ?? PAGES.map((p) => p.key)
export const can = (profile, key) => profile?.role === 'boss' || permsOf(profile).includes(key)

export const money = (n) => `${Number(n || 0).toLocaleString('fr-FR')} $`
