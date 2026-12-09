import { useState } from 'react'
import { CalendarBlank, Eye, PaperPlaneTilt } from '@phosphor-icons/react'

const pad = (n) => String(n).padStart(2, '0')
// Date -> valeur d'un <input type="datetime-local"> (heure locale)
export const toLocalInput = (d) => {
  const x = new Date(d)
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(x.getHours())}:${pad(x.getMinutes())}`
}
export const fmtWhen = (d) => new Date(d).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// Etat de mise en ligne : 'draft' | 'scheduled' | 'live'
export function liveState(visible, at) {
  if (!visible) return 'draft'
  return at && new Date(at) > new Date() ? 'scheduled' : 'live'
}

export function StateTag({ state, at }) {
  if (state === 'live') return <span className="tag ok">Publié</span>
  if (state === 'scheduled') return <span className="tag sched"><CalendarBlank size={12} weight="bold" /> Le {fmtWhen(at)}</span>
  return <span className="tag wait">Brouillon</span>
}

// Barre d'actions : brouillon, aperçu, programmer, publier
export default function PublishBar({ state, at, busy, onDraft, onPublish, onPreview, onDelete }) {
  const [open, setOpen] = useState(state === 'scheduled')
  const [when, setWhen] = useState(() => toLocalInput(state === 'scheduled' ? at : Date.now() + 3600e3))
  const future = when && new Date(when) > new Date()
  return (
    <div className="publish-bar">
      {open && (
        <div className="sched-row">
          <CalendarBlank size={18} />
          <span>Mettre en ligne le</span>
          <input type="datetime-local" value={when} min={toLocalInput(Date.now())} onChange={(e) => setWhen(e.target.value)} />
          <button type="button" className="btn" disabled={busy || !future} onClick={() => onPublish(new Date(when).toISOString())}>
            {state === 'scheduled' ? 'Changer la date' : 'Programmer'}
          </button>
          <button type="button" className="btn ghost small" onClick={() => setOpen(false)}>Annuler</button>
        </div>
      )}
      <div className="editor-actions">
        {onDelete && <button type="button" className="btn danger" onClick={onDelete} disabled={busy}>Supprimer</button>}
        <span className="grow" />
        {onPreview && <button type="button" className="btn ghost" onClick={onPreview} disabled={busy}><Eye size={18} /> Aperçu</button>}
        <button type="button" className="btn ghost" onClick={onDraft} disabled={busy}>{state === 'draft' ? 'Enregistrer en brouillon' : 'Repasser en brouillon'}</button>
        {!open && <button type="button" className="btn ghost" onClick={() => setOpen(true)} disabled={busy}><CalendarBlank size={18} /> Programmer</button>}
        <button type="button" className="btn" onClick={() => onPublish(null)} disabled={busy}>
          <PaperPlaneTilt size={18} /> {state === 'live' ? 'Mettre à jour' : 'Publier maintenant'}
        </button>
      </div>
    </div>
  )
}
