import { useRef, useState } from 'react'
import { PaperPlaneRight, Paperclip, X, DownloadSimple, FileText, FilePdf, FileZip, FileAudio, FileVideo, CircleNotch } from '@phosphor-icons/react'
import { uploadFile } from '../lib/upload'

const MAX_FILES = 6
const MAX_SIZE = 50 * 1024 * 1024

export const fileSize = (n) => {
  if (!n) return ''
  if (n < 1024) return `${n} o`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} Ko`
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`
}
// lien qui force le telechargement (Supabase Storage : ?download=nom)
export const downloadUrl = (f) => `${f.url}?download=${encodeURIComponent(f.name || 'fichier')}`
const kindOf = (f) => {
  const t = f.type || ''
  if (t.startsWith('image/')) return 'image'
  if (t.startsWith('video/')) return 'video'
  if (t.startsWith('audio/')) return 'audio'
  return 'file'
}
function FileIco({ f, size = 22 }) {
  const t = f.type || ''
  const Ico = t.includes('pdf') ? FilePdf : t.includes('zip') || t.includes('rar') || t.includes('7z') ? FileZip
    : t.startsWith('audio/') ? FileAudio : t.startsWith('video/') ? FileVideo : FileText
  return <Ico size={size} weight="duotone" />
}

export function DownloadBtn({ f, label }) {
  return (
    <a className="ck-dl" href={downloadUrl(f)} download={f.name} onClick={(e) => e.stopPropagation()} aria-label={`Télécharger ${f.name}`} title="Télécharger">
      <DownloadSimple size={16} weight="bold" />{label && <span>{label}</span>}
    </a>
  )
}

// Pieces jointes d'un message : images et videos affichees, le reste en fichier ; tout est telechargeable
export function Attachments({ files }) {
  const [zoom, setZoom] = useState(null)
  if (!files?.length) return null
  return (
    <div className="ck-files">
      {files.map((f, i) => {
        const k = kindOf(f)
        if (k === 'image') return (
          <figure key={i} className="ck-media">
            <button type="button" className="ck-img" onClick={() => setZoom(f)} aria-label={`Agrandir ${f.name}`}><img src={f.url} alt={f.name} loading="lazy" /></button>
            <DownloadBtn f={f} />
          </figure>
        )
        if (k === 'video') return (
          <figure key={i} className="ck-media">
            <video src={f.url} controls preload="metadata" />
            <DownloadBtn f={f} />
          </figure>
        )
        if (k === 'audio') return (
          <div key={i} className="ck-audio">
            <audio src={f.url} controls preload="metadata" />
            <DownloadBtn f={f} />
          </div>
        )
        return (
          <a key={i} className="ck-file" href={downloadUrl(f)} download={f.name} title="Télécharger">
            <FileIco f={f} />
            <span><b>{f.name}</b><small>{fileSize(f.size) || 'Fichier'}</small></span>
            <DownloadSimple size={18} weight="bold" />
          </a>
        )
      })}
      {zoom && (
        <div className="ck-zoom" onClick={() => setZoom(null)} role="dialog" aria-label={zoom.name}>
          <img src={zoom.url} alt={zoom.name} onClick={(e) => e.stopPropagation()} />
          <div className="ck-zoom-bar" onClick={(e) => e.stopPropagation()}>
            <span>{zoom.name}</span>
            <DownloadBtn f={zoom} label="Télécharger" />
            <button type="button" className="ck-dl" onClick={() => setZoom(null)} aria-label="Fermer"><X size={16} weight="bold" /></button>
          </div>
        </div>
      )}
    </div>
  )
}

// Zone d'envoi : texte + pieces jointes (bouton, glisser-deposer, Ctrl+V)
// onSend(body, files) -> message d'erreur ou null
export function Composer({ onSend, placeholder, disabled }) {
  const [text, setText] = useState('')
  const [items, setItems] = useState([]) // { id, name, type, size, url?, busy, err?, preview? }
  const [err, setErr] = useState('')
  const [sending, setSending] = useState(false)
  const [over, setOver] = useState(false)
  const input = useRef(null)

  function add(list) {
    const files = [...list]
    if (!files.length) return
    setErr('')
    const room = MAX_FILES - items.length
    if (room <= 0) return setErr(`${MAX_FILES} pièces jointes maximum par message.`)
    if (files.length > room) setErr(`${MAX_FILES} pièces jointes maximum par message.`)
    files.slice(0, room).forEach((file) => {
      const id = crypto.randomUUID()
      if (file.size > MAX_SIZE) return setErr(`${file.name} dépasse 50 Mo.`)
      const preview = file.type.startsWith('image/') ? URL.createObjectURL(file) : null
      const name = file.name || 'fichier'
      setItems((s) => [...s, { id, name, type: file.type, size: file.size, busy: true, preview }])
      uploadFile(file)
        .then((url) => setItems((s) => s.map((x) => (x.id === id ? { ...x, url, busy: false } : x))))
        .catch(() => setItems((s) => s.map((x) => (x.id === id ? { ...x, busy: false, err: true } : x))))
    })
  }
  function remove(id) {
    setItems((s) => s.filter((x) => x.id !== id))
  }

  const uploading = items.some((x) => x.busy)
  const ready = items.filter((x) => x.url)
  const canSend = !disabled && !sending && !uploading && (text.trim() || ready.length)

  async function send(e) {
    e?.preventDefault()
    if (!canSend) return
    setSending(true)
    const files = ready.map(({ url, name, type, size }) => ({ url, name, type, size }))
    const problem = await onSend(text.trim(), files)
    setSending(false)
    if (problem) return setErr(problem)
    items.forEach((x) => x.preview && URL.revokeObjectURL(x.preview))
    setText('')
    setItems([])
    setErr('')
  }

  return (
    <div
      className={`ck-composer${over ? ' over' : ''}`}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false) }}
      onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); setOver(false); add(e.dataTransfer.files) } }}
    >
      {items.length > 0 && (
        <div className="ck-pending">
          {items.map((x) => (
            <span key={x.id} className={`ck-chip${x.err ? ' bad' : ''}`}>
              {x.preview ? <img src={x.preview} alt="" /> : <FileIco f={x} size={18} />}
              <span><b>{x.name}</b><small>{x.err ? 'Échec de l’envoi' : x.busy ? 'Envoi…' : fileSize(x.size)}</small></span>
              {x.busy ? <CircleNotch size={16} className="ck-spin" /> : <button type="button" onClick={() => remove(x.id)} aria-label={`Retirer ${x.name}`}><X size={14} weight="bold" /></button>}
            </span>
          ))}
        </div>
      )}
      <form className="lc-send" onSubmit={send}>
        <input ref={input} type="file" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = '' }} />
        <button type="button" className="ck-clip" onClick={() => input.current?.click()} disabled={disabled} aria-label="Joindre un fichier" title="Joindre un fichier">
          <Paperclip size={20} />
        </button>
        <textarea
          rows={1} value={text} maxLength={1000} placeholder={placeholder} disabled={disabled}
          onChange={(e) => { setText(e.target.value); setErr('') }}
          onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); add(e.clipboardData.files) } }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) send(e) }}
        />
        <button className="lc-go" disabled={!canSend} aria-label="Envoyer"><PaperPlaneRight size={20} weight="fill" /></button>
      </form>
      {err && <p className="lc-err">{err}</p>}
    </div>
  )
}
