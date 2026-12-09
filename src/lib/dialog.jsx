import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { WarningCircle, Info } from '@phosphor-icons/react'

// Remplace confirm() / alert() du navigateur par des fenetres de l'app.
// ask(message, { ok, danger }) -> Promise<boolean> ; notify(message) -> Promise<void>
let push = null
const queue = []

function open(d) {
  return new Promise((resolve) => {
    const item = { ...d, resolve }
    if (push) push(item)
    else queue.push(item)
  })
}

export const ask = (message, opts = {}) => open({ kind: 'ask', message: String(message), ...opts })
export const notify = (message, opts = {}) => open({ kind: 'info', message: String(message), ...opts })

const isDanger = (m) => /supprimer|retirer|définitive|irréversible|clôturer/i.test(m)

export function DialogHost() {
  const [list, setList] = useState([])
  const okRef = useRef(null)
  useEffect(() => {
    push = (item) => setList((l) => [...l, item])
    if (queue.length) setList((l) => [...l, ...queue.splice(0)])
    return () => { push = null }
  }, [])

  const cur = list[0]
  const done = (v) => { cur.resolve(v); setList((l) => l.slice(1)) }

  useEffect(() => {
    if (!cur) return
    okRef.current?.focus()
    const k = (e) => {
      if (e.key === 'Escape') { e.stopImmediatePropagation(); done(cur.kind === 'ask' ? false : undefined) }
    }
    document.addEventListener('keydown', k, true)
    return () => document.removeEventListener('keydown', k, true)
  })

  if (!cur) return null
  const danger = cur.danger ?? (cur.kind === 'ask' && isDanger(cur.message))
  const [head, ...rest] = cur.message.split('\n')
  return createPortal(
    <div className="overlay dlg-overlay" onMouseDown={(e) => e.target === e.currentTarget && done(cur.kind === 'ask' ? false : undefined)}>
      <div className={`modal dlg${danger ? ' danger' : ''}`} role="alertdialog" aria-modal="true">
        <span className="dlg-ico">{cur.kind === 'ask' ? <WarningCircle size={26} weight="fill" /> : <Info size={26} weight="fill" />}</span>
        <strong className="dlg-title">{head}</strong>
        {rest.join('\n').trim() && <p className="dlg-text">{rest.join('\n').trim()}</p>}
        <div className="dlg-actions">
          {cur.kind === 'ask' && <button className="btn ghost" onClick={() => done(false)}>Annuler</button>}
          <button ref={okRef} className={`btn${danger ? ' danger' : ''}`} onClick={() => done(cur.kind === 'ask' ? true : undefined)}>
            {cur.ok ?? (cur.kind === 'ask' ? 'Confirmer' : 'OK')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
