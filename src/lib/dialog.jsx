import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { WarningCircle, Info, PencilSimpleLine } from '@phosphor-icons/react'

// Remplace confirm() / alert() du navigateur par des fenetres de l'app.
// ask(message, { ok, danger }) -> Promise<boolean>
// notify(message) -> Promise<void>
// askText(message, { placeholder, ok, danger }) -> Promise<string|null> (texte obligatoire, null si annule)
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
export const askText = (message, opts = {}) => open({ kind: 'text', message: String(message), ...opts })

const isDanger = (m) => /supprimer|retirer|définitive|irréversible|clôturer/i.test(m)

export function DialogHost() {
  const [list, setList] = useState([])
  const [text, setText] = useState('')
  const okRef = useRef(null)
  const inRef = useRef(null)
  useEffect(() => {
    push = (item) => setList((l) => [...l, item])
    if (queue.length) setList((l) => [...l, ...queue.splice(0)])
    return () => { push = null }
  }, [])

  const cur = list[0]
  const cancelValue = cur?.kind === 'ask' ? false : cur?.kind === 'text' ? null : undefined
  const okValue = () => (cur.kind === 'ask' ? true : cur.kind === 'text' ? text.trim() : undefined)
  const done = (v) => { cur.resolve(v); setText(''); setList((l) => l.slice(1)) }

  useEffect(() => {
    if (!cur) return
    const k = (e) => {
      if (e.key === 'Escape') { e.stopImmediatePropagation(); done(cancelValue) }
    }
    document.addEventListener('keydown', k, true)
    return () => document.removeEventListener('keydown', k, true)
  })
  useEffect(() => { (inRef.current ?? okRef.current)?.focus() }, [cur])

  if (!cur) return null
  const danger = cur.danger ?? (cur.kind !== 'info' && isDanger(cur.message))
  const [head, ...rest] = cur.message.split('\n')
  const body = rest.join('\n').trim()
  const Ico = cur.kind === 'info' ? Info : cur.kind === 'text' ? PencilSimpleLine : WarningCircle
  return createPortal(
    <div className="overlay dlg-overlay" onMouseDown={(e) => e.target === e.currentTarget && done(cancelValue)}>
      <div className={`modal dlg${danger ? ' danger' : ''}`} role="alertdialog" aria-modal="true">
        <span className="dlg-ico"><Ico size={26} weight="fill" /></span>
        <strong className="dlg-title">{head}</strong>
        {body && <p className="dlg-text">{body}</p>}
        {cur.kind === 'text' && (
          <textarea ref={inRef} className="dlg-input" rows={3} value={text} placeholder={cur.placeholder ?? ''}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && text.trim()) { e.preventDefault(); done(okValue()) } }} />
        )}
        <div className="dlg-actions">
          {cur.kind !== 'info' && <button className="btn ghost" onClick={() => done(cancelValue)}>Annuler</button>}
          <button ref={okRef} className={`btn${danger ? ' danger' : ''}`} disabled={cur.kind === 'text' && !text.trim()} onClick={() => done(okValue())}>
            {cur.ok ?? (cur.kind === 'info' ? 'OK' : 'Confirmer')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
