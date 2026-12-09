import { useEffect, useState } from 'react'

const DURATION = 2300

/* Ecran de demarrage de la tablette : logo Dock My Life anime, toucher pour passer */
export default function Splash({ onDone }) {
  const [out, setOut] = useState(false)
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const a = setTimeout(() => setOut(true), reduce ? 400 : DURATION)
    const b = setTimeout(onDone, (reduce ? 400 : DURATION) + 450)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [onDone])
  const skip = () => { setOut(true); setTimeout(onDone, 450) }
  return (
    <div className={`splash${out ? ' out' : ''}`} onClick={skip} role="presentation">
      <span className="splash-glow" />
      <div className="splash-logo">
        <span className="splash-icon">
          <span className="splash-ring" />
          <img src="/brand/dock-icon.png" alt="Lifeinvader" draggable={false} />
          <span className="splash-shine" />
        </span>
        <span className="splash-bar" />
        <span className="splash-text"><img src="/brand/dock-text.png" alt="Dock My Life" draggable={false} /></span>
      </div>
      <span className="splash-load"><i /></span>
    </div>
  )
}
