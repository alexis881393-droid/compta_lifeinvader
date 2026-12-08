import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Cropper from 'react-easy-crop'
import { ArrowClockwise, ArrowCounterClockwise, MagnifyingGlassMinus, MagnifyingGlassPlus, Crop, X } from '@phosphor-icons/react'

export const A4 = 1 / Math.SQRT2

const PRESETS = [
  { key: 'orig', label: 'Original', aspect: null },
  { key: 'sq', label: 'Carré', aspect: 1 },
  { key: 'p34', label: 'Portrait 3:4', aspect: 3 / 4 },
  { key: 'a4', label: 'A4', aspect: A4 },
  { key: 'l43', label: 'Paysage 4:3', aspect: 4 / 3 },
  { key: 'l169', label: '16:9', aspect: 16 / 9 },
]
const MAX_SIDE = 2400

const loadImage = (src) => new Promise((ok, ko) => {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => ok(img)
  img.onerror = () => ko(new Error('image illisible'))
  img.src = src
})

// Decoupe la zone choisie (avec rotation) et renvoie un nouveau fichier
async function cropToFile(src, area, rotation, file) {
  const img = await loadImage(src)
  const rad = (rotation * Math.PI) / 180
  const sin = Math.abs(Math.sin(rad))
  const cos = Math.abs(Math.cos(rad))
  const bw = img.naturalWidth * cos + img.naturalHeight * sin
  const bh = img.naturalWidth * sin + img.naturalHeight * cos
  const rot = document.createElement('canvas')
  rot.width = Math.round(bw)
  rot.height = Math.round(bh)
  const r = rot.getContext('2d')
  r.translate(bw / 2, bh / 2)
  r.rotate(rad)
  r.translate(-img.naturalWidth / 2, -img.naturalHeight / 2)
  r.drawImage(img, 0, 0)

  const scale = Math.min(1, MAX_SIDE / Math.max(area.width, area.height))
  const out = document.createElement('canvas')
  out.width = Math.max(1, Math.round(area.width * scale))
  out.height = Math.max(1, Math.round(area.height * scale))
  const o = out.getContext('2d')
  o.imageSmoothingQuality = 'high'
  o.drawImage(rot, area.x, area.y, area.width, area.height, 0, 0, out.width, out.height)

  const type = /png|webp|gif/.test(file.type) ? 'image/png' : 'image/jpeg'
  const blob = await new Promise((ok) => out.toBlob(ok, type, 0.92))
  const name = (file.name || 'image').replace(/\.[^.]+$/, '') + (type === 'image/png' ? '.png' : '.jpg')
  return new File([blob], name, { type })
}

function CropDialog({ file, opts, index, total, onDone, onKeep, onKeepAll, onCancel }) {
  const [src, setSrc] = useState(null)
  const [natural, setNatural] = useState(1)
  const [preset, setPreset] = useState(opts.aspect ? null : opts.preset || 'orig')
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [rotation, setRotation] = useState(0)
  const [busy, setBusy] = useState(false)
  const area = useRef(null)

  useEffect(() => {
    const url = URL.createObjectURL(file)
    setSrc(url)
    setCrop({ x: 0, y: 0 })
    setZoom(1)
    setRotation(0)
    return () => URL.revokeObjectURL(url)
  }, [file])

  // Echap ferme seulement le recadrage, pas la fenetre en dessous
  useEffect(() => {
    const h = (e) => {
      if (e.key !== 'Escape' && e.key !== 'Enter') return
      e.stopImmediatePropagation()
      e.preventDefault()
      if (e.key === 'Escape') onCancel()
      else document.getElementById('crop-ok')?.click()
    }
    window.addEventListener('keydown', h, true)
    return () => window.removeEventListener('keydown', h, true)
  }, [onCancel])

  const aspect = opts.aspect || PRESETS.find((p) => p.key === preset)?.aspect || natural
  const onComplete = useCallback((_, px) => { area.current = px }, [])

  async function validate() {
    if (!area.current) return
    setBusy(true)
    try { onDone(await cropToFile(src, area.current, rotation, file)) } catch { onKeep() }
    setBusy(false)
  }

  return createPortal(
    <div className="overlay crop-overlay">
      <div className="crop-box" role="dialog" aria-label="Recadrer l'image">
        <header className="crop-head">
          <h3><Crop size={20} /> {opts.title || "Recadrer l'image"}{total > 1 && <small> · {index + 1} / {total}</small>}</h3>
          <button className="icon-btn" onClick={onCancel} aria-label="Annuler"><X size={18} /></button>
        </header>
        <div className="crop-stage">
          {src && (
            <Cropper image={src} crop={crop} zoom={zoom} rotation={rotation} aspect={aspect}
              cropShape={opts.round ? 'round' : 'rect'} showGrid={!opts.round} minZoom={1} maxZoom={5} zoomSpeed={0.15}
              onCropChange={setCrop} onZoomChange={setZoom} onRotationChange={setRotation} onCropComplete={onComplete}
              onMediaLoaded={(m) => setNatural(m.naturalWidth / m.naturalHeight)} objectFit="contain" />
          )}
        </div>
        {!opts.aspect && (
          <div className="crop-presets">
            {PRESETS.map((p) => (
              <button key={p.key} className={`chip${preset === p.key ? ' on' : ''}`} onClick={() => setPreset(p.key)}>{p.label}</button>
            ))}
          </div>
        )}
        <div className="crop-tools">
          <button className="icon-btn" onClick={() => setZoom((z) => Math.max(1, z - 0.25))} aria-label="Dézoomer"><MagnifyingGlassMinus size={18} /></button>
          <input type="range" min="1" max="5" step="0.01" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Zoom" />
          <button className="icon-btn" onClick={() => setZoom((z) => Math.min(5, z + 0.25))} aria-label="Zoomer"><MagnifyingGlassPlus size={18} /></button>
          <span className="crop-sep" />
          <button className="icon-btn" onClick={() => setRotation((r) => (r - 90) % 360)} aria-label="Tourner à gauche"><ArrowCounterClockwise size={18} /></button>
          <button className="icon-btn" onClick={() => setRotation((r) => (r + 90) % 360)} aria-label="Tourner à droite"><ArrowClockwise size={18} /></button>
        </div>
        <p className="hint-line">Glisse l'image pour la placer, molette ou curseur pour zoomer.{opts.hint ? ` ${opts.hint}` : ''}</p>
        <div className="editor-actions">
          <button className="btn ghost" onClick={onKeep} disabled={busy}>Garder l'original</button>
          {total - index > 1 && <button className="btn ghost" onClick={onKeepAll} disabled={busy}>Garder toutes les originales</button>}
          <span className="grow" />
          <button id="crop-ok" className="btn" onClick={validate} disabled={busy}>{busy ? 'Recadrage…' : 'Valider le recadrage'}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

// const { cropFiles, cropper } = useCropper()
// const files = await cropFiles(fileList, { aspect, round, title }) : [] si annule
export function useCropper() {
  const [job, setJob] = useState(null)

  const cropFiles = useCallback((files, opts = {}) => new Promise((resolve) => {
    const list = [...files]
    if (!list.length) return resolve([])
    setJob({ list, opts, i: 0, out: [], resolve })
  }), [])

  const finish = (j, out) => { setJob(null); j.resolve(out) }
  const push = (f) => {
    const out = [...job.out, f]
    if (job.i + 1 >= job.list.length) finish(job, out)
    else setJob({ ...job, i: job.i + 1, out })
  }

  const cropper = job && (
    <CropDialog
      key={job.i}
      file={job.list[job.i]}
      opts={job.opts}
      index={job.i}
      total={job.list.length}
      onDone={push}
      onKeep={() => push(job.list[job.i])}
      onKeepAll={() => finish(job, [...job.out, ...job.list.slice(job.i)])}
      onCancel={() => finish(job, job.out)}
    />
  )
  return { cropFiles, cropper }
}

// Recupere une image deja en ligne pour la recadrer
export async function urlToFile(url) {
  const res = await fetch(url)
  const blob = await res.blob()
  return new File([blob], decodeURIComponent(url.split('/').pop().split('?')[0]) || 'image', { type: blob.type })
}
