import { useEffect, useRef } from 'react'

// Chiffre qui defile jusqu'a sa valeur (ecrit dans le DOM, pas de re-render)
export default function CountUp({ value, duration = 1100 }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.textContent = value.toLocaleString('fr-FR')
      return
    }
    let raf
    const t0 = performance.now()
    const step = (t) => {
      const p = Math.min(1, (t - t0) / duration)
      const eased = 1 - Math.pow(1 - p, 4)
      el.textContent = Math.round(value * eased).toLocaleString('fr-FR')
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value, duration])
  return <span ref={ref}>0</span>
}
