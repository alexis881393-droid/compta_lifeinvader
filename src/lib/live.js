import { useEffect, useRef } from 'react'

// Rafraichit les donnees d'une page tout seul : toutes les `ms` quand l'onglet est visible,
// et des que l'on revient sur l'onglet. Pas de rechargement pendant qu'une fenetre (dialogue) est ouverte.
export function useLive(load, ms = 8000, enabled = true) {
  const ref = useRef(load)
  ref.current = load
  useEffect(() => {
    if (!enabled) return
    let busy = false
    const tick = async () => {
      if (busy || document.visibilityState !== 'visible') return
      if (document.querySelector('.modal')) return
      busy = true
      try { await ref.current() } catch { /* on reessaie au prochain tour */ }
      busy = false
    }
    const id = setInterval(tick, ms)
    const onVis = () => { if (document.visibilityState === 'visible') tick() }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('focus', onVis)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('focus', onVis) }
  }, [ms, enabled])
}
