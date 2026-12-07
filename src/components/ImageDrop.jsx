import { useEffect, useRef, useState } from 'react'
import { uploadFile, isImage } from '../lib/upload'
import Icon from './Icon'

// Image par clic (explorateur Windows), glisser-deposer ou Ctrl+V
export default function ImageDrop({ value, onChange }) {
  const input = useRef()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function take(files) {
    const f = [...files].find(isImage)
    if (!f) return
    setBusy(true)
    setErr('')
    try {
      onChange(await uploadFile(f))
    } catch (e) {
      setErr("Envoi impossible : " + e.message)
    }
    setBusy(false)
  }

  useEffect(() => {
    const h = (e) => {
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
        className="dropzone"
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
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => take(e.target.files)} />
      {value && <button type="button" className="btn small ghost" style={{ marginTop: 8 }} onClick={() => onChange('')}>Retirer l'image</button>}
      {err && <p className="msg">{err}</p>}
    </div>
  )
}
