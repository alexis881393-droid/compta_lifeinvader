// Bouquets d'abonnement de la tablette (prix mensuels reglables dans la compta)
export const BOUQUETS = [
  { key: 'mag', code: 'ABO-MAG', label: 'Life Magazine', desc: 'Accès à tout le bouquet de magazines', icon: '/brand/li-magazine.png', color: '#e3121a', price: 300 },
  { key: 'tv', code: 'ABO-TV', label: 'Life TV+', desc: 'Accès à tout le catalogue vidéo, hors Life News', icon: '/brand/li-ltv.png', color: '#7a1fd8', price: 500 },
  { key: 'news', code: 'ABO-NEWS', label: 'Life News', desc: 'Accès à tout le catalogue d’information', color: '#1663e0', price: 200, soon: true },
  { key: 'music', code: 'ABO-MUSIC', label: 'Life Music', desc: 'Accès à tout le catalogue musical', color: '#e5128c', price: 200, soon: true },
  { key: 'full', code: 'ABO-FULL', label: 'Bouquet complet', desc: 'Life Magazine, Life TV+, Life News et Life Music', color: '#f5c542', price: 800, full: true },
]
export const bouquetOf = (k) => BOUQUETS.find((b) => b.key === k)
export const priceOf = (prices, k) => Number(prices?.[k] ?? bouquetOf(k)?.price ?? 0)
// Total d'une selection : le complet remplace tout le reste
export const totalOf = (prices, keys) => (keys.includes('full') ? priceOf(prices, 'full') : keys.reduce((a, k) => a + priceOf(prices, k), 0))
// Ce que coutent les 4 bouquets pris separement
export const separateTotal = (prices) => ['mag', 'tv', 'news', 'music'].reduce((a, k) => a + priceOf(prices, k), 0)

// Durees d'abonnement : les prix sont a la semaine, remise sur le mois et sur l'an
export const PERIODS = [
  { key: 'week', label: '1 semaine', days: 7, weeks: 1, off: 0 },
  { key: 'month', label: '1 mois', days: 30, weeks: 4, off: 0.1 },
  { key: 'year', label: '1 an', days: 365, weeks: 52, off: 0.3 },
]
export const periodOf = (k) => PERIODS.find((p) => p.key === k)
export const periodPrice = (prices, bouquet, period) => {
  const p = periodOf(period) ?? PERIODS[0]
  return Math.round(priceOf(prices, bouquet) * p.weeks * (1 - p.off))
}
