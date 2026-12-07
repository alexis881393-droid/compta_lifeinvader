import { useEffect } from 'react'
import Icon from './Icon'

export default function Modal({ title, onClose, wide, children }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${wide ? ' wide' : ''}`}>
        <header>
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="close" /></button>
        </header>
        {children}
      </div>
    </div>
  )
}
