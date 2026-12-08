import { useEffect, useRef, useState } from 'react'
import { uploadFile, isImage } from '../lib/upload'
import { useCropper, urlToFile } from './Cropper'
import Icon from './Icon'

// Image par clic (explorateur Windows), glisser-deposer ou Ctrl+V, avec recadrage avant envoi.
// crop : options du recadrage ({ aspect, round, title, preset }) ou false pour envoyer tel quel
export default function ImageDrop({ value, onChange, crop = {} }) {
  const input = useRef()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const { cropFiles, cropper } = useCropper()

  async function send(f) {
    setBusy(true)
    setErr('')
    try {
      onChange(await uploadFile(f))
    } catch (e) {
      setErr('Envoi impossible : ' + e.message)
    }
    setBusy(false)
  }

  async function take(files) {
    const f = [...files].find(isImage)
    if (!f) return
    if (crop === false) return send(f)
    const [out] = await cropFiles([f], crop)
    if (out) send(out)
  }

  async function recrop() {
    try {
      const f = await urlToFile(value)
      const [out] = await cropFiles([f], crop || {})
      if (out && out !== f) send(out)
    } catch {
      setErr('Impossible de recadrer cette image.')
    }
  }

  useEffect(() => {
    const h = (e) => {
      if (cropper) return
      if (e.clipboardData?.files?.length) {
        e.preventDefault()
        take(e.clipboardData.files)
      }
    }
    document.addEventListener('paste', h)
    return () => document.removeEventListener('paste', h)
  })

  return (
    <div>
      <div
        className={`dropzone${crop && crop.round ? ' round' : ''}`}
        style={value ? { backgroundImage: `url(${value})` } : undefined}
        onClick={() => input.current.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); take(e.dataTransfer.files) }}
      >
        {!value && (
          <span><Icon name="upload" size={26} /><br />{busy ? 'Envoi…' : 'Clique, dépose une image ou fais Ctrl+V'}</span>
        )}
        {value && busy && <span className="drop-busy">Envoi…</span>}
      </div>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { take(e.target.files); e.target.value = '' }} />
      {value && (
        <div className="row" style={{ marginTop: 8, gap: 8 }}>
          {crop !== false && <button type="button" className="btn small ghost" onClick={recrop} disabled={busy}>Recadrer</button>}
          <button type="button" className="btn small ghost" onClick={() => onChange('')}>Retirer l'image</button>
        </div>
      )}
      {err && <p className="msg">{err}</p>}
      {cropper}
    </div>
  )
}
