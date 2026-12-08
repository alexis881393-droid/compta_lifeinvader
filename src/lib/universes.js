// Univers fixes des magazines (icones dans public/brand)
export const UNIVERSES = [
  { key: 'people', label: 'Li People', color: '#e5128c', icon: '/brand/li-people.png', tagline: 'Stars, soirées et potins de Los Santos' },
  { key: 'auto', label: 'Li Auto', color: '#1663e0', icon: '/brand/li-auto.png', tagline: 'Bolides, tuning et essais' },
  { key: 'tech', label: 'Li Tech', color: '#43b51f', icon: '/brand/li-tech.png', tagline: 'Gadgets, réseaux et nouveautés' },
  { key: 'style', label: 'Li Style', color: '#f59a0b', icon: '/brand/li-style.png', tagline: 'Mode, beauté et tendances' },
  { key: 'gaming', label: 'Li Gaming', color: '#7a1fd8', icon: '/brand/li-gaming.png', tagline: 'Jeux, tournois et e-sport' },
]
export const universeOf = (k) => UNIVERSES.find((u) => u.key === k)
