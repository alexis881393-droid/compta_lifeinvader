import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { uploadFile, isImage } from '../lib/upload'
import Modal from '../components/Modal'
import ImageDrop from '../components/ImageDrop'
import { useCropper } from '../components/Cropper'
import Icon from '../components/Icon'

const TYPE_LABEL = { folder: 'Dossier', text: 'Note', link: 'Lien', task: 'Tâche', image: 'Image', file: 'Fichier' }

function ItemForm({ type, item, onSave, onClose }) {
  const [title, setTitle] = useState(item?.title ?? '')
  const [content, setContent] = useState(item?.content ?? '')
  const [url, setUrl] = useState(item?.url ?? '')
  const long = type === 'text'
  return (
    <Modal title={`${item ? 'Modifier' : 'Nouveau'} · ${TYPE_LABEL[type]}`} onClose={onClose} wide={long}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          onSave({ id: item?.id, type, title, content, url: type === 'link' ? url : null })
        }}
      >
        <label>
          {type === 'folder' ? 'Nom du dossier' : 'Titre'}
          <input value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus />
        </label>
        {type === 'link' && (
          <label>Adresse<input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" required /></label>
        )}
        {(type === 'text' || type === 'task' || type === 'link') && (
          <label>
            {type === 'text' ? 'Contenu' : 'Détails (facultatif)'}
            <textarea rows={long ? 14 : 4} value={content} onChange={(e) => setContent(e.target.value)} />
          </label>
        )}
        <button className="btn">Enregistrer</button>
      </form>
    </Modal>
  )
}

function MembersModal({ project, current, token, onClose, onDone }) {
  const [all, setAll] = useState([])
  const [sel, setSel] = useState(new Set(current.map((m) => m.id)))
  useEffect(() => {
    supabase.from('members').select('id, username, full_name, role').eq('active', true).order('username')
      .then((r) => setAll((r.data ?? []).filter((m) => m.role !== 'boss')))
  }, [])
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  async function save() {
    await supabase.rpc('project_members_set', { p_token: token, p_project: project.id, p_members: [...sel] })
    onDone()
  }
  return (
    <Modal title="Membres du projet" onClose={onClose}>
      <p className="sub">Le patron voit toujours tous les projets. Coche les employés qui peuvent travailler ici.</p>
      <div className="member-list">
        {all.length === 0 && <p className="sub">Aucun employé actif pour le moment.</p>}
        {all.map((m) => (
          <label key={m.id} className="check">
            <input type="checkbox" checked={sel.has(m.id)} onChange={() => toggle(m.id)} />
            <span>{m.full_name || m.username} <small>@{m.username}</small></span>
          </label>
        ))}
      </div>
      <button className="btn" onClick={save}>Enregistrer</button>
    </Modal>
  )
}

function SettingsModal({ project, token, onClose, onDone }) {
  const nav = useNavigate()
  const [title, setTitle] = useState(project.title)
  const [cover, setCover] = useState(project.cover_url ?? '')
  async function save(e) {
    e.preventDefault()
    await supabase.rpc('project_update', { p_token: token, p_id: project.id, p_title: title, p_cover: cover || null })
    onDone()
  }
  async function del() {
    if (!confirm(`Supprimer définitivement « ${project.title} » et tout son contenu ?`)) return
    await supabase.rpc('project_delete', { p_token: token, p_id: project.id })
    nav('/projets')
  }
  return (
    <Modal title="Réglages du projet" onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label>Titre<input value={title} onChange={(e) => setTitle(e.target.value)} required /></label>
        <label>Image de couverture</label>
        <ImageDrop value={cover} onChange={setCover} crop={{ preset: 'l169', title: 'Image du projet' }} />
        <button className="btn">Enregistrer</button>
        <button type="button" className="btn danger" onClick={del}>Supprimer le projet</button>
      </form>
    </Modal>
  )
}

export default function ProjectView() {
  const pid = Number(useParams().id)
  const { token, isBoss } = useAuth()
  const [sp, setSp] = useSearchParams()
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const [modal, setModal] = useState(null)
  const [uploading, setUploading] = useState(0)
  const { cropFiles, cropper } = useCropper()
  const [dragging, setDragging] = useState(false)

  const load = useCallback(async () => {
    const { data: d, error } = await supabase.rpc('project_get', { p_token: token, p_project: pid })
    if (error) setErr(error.message === 'interdit' ? "Tu n'as pas accès à ce projet." : error.message)
    else { setData(d); setErr('') }
  }, [token, pid])

  useEffect(() => {
    load()
    const t = setInterval(load, 10000)
    return () => clearInterval(t)
  }, [load])

  const items = useMemo(() => data?.items ?? [], [data])
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const wanted = sp.get('d') ? Number(sp.get('d')) : null
  const dir = wanted && byId.has(wanted) ? wanted : null
  const chain = []
  for (let c = dir ? byId.get(dir) : null; c; c = c.parent_id ? byId.get(c.parent_id) : null) chain.unshift(c)
  const current = items
    .filter((i) => (i.parent_id ?? null) === dir)
    .sort((a, b) => (a.type === 'folder' ? 0 : 1) - (b.type === 'folder' ? 0 : 1))
  const go = (id) => setSp(id ? { d: id } : {})

  async function save(f) {
    const { error } = await supabase.rpc('item_save', {
      p_token: token, p_project: pid, p_id: f.id ?? null, p_parent: f.id ? null : dir,
      p_type: f.type, p_title: f.title ?? null, p_content: f.content ?? null, p_url: f.url ?? null, p_done: f.done ?? null,
    })
    if (error) alert(error.message)
    setModal(null)
    load()
  }

  async function remove(i) {
    const extra = i.type === 'folder' ? ' et tout son contenu' : ''
    if (!confirm(`Supprimer « ${i.title || TYPE_LABEL[i.type]} »${extra} ?`)) return
    await supabase.rpc('item_delete', { p_token: token, p_id: i.id })
    load()
  }

  const importFiles = useCallback(async (raw) => {
    // les images passent par le recadrage, les autres fichiers partent tels quels
    const imgs = raw.filter(isImage)
    const cropped = imgs.length ? await cropFiles(imgs, { title: 'Recadrer avant import' }) : []
    const files = [...cropped, ...raw.filter((f) => !isImage(f))]
    for (const file of files) {
      setUploading((n) => n + 1)
      try {
        const url = await uploadFile(file)
        await supabase.rpc('item_save', {
          p_token: token, p_project: pid, p_id: null, p_parent: dir,
          p_type: isImage(file) ? 'image' : 'file', p_title: file.name, p_content: null, p_url: url, p_done: null,
        })
      } catch (e) {
        alert(`Envoi impossible (${file.name}) : ${e.message}`)
      }
      setUploading((n) => n - 1)
    }
    load()
  }, [token, pid, dir, load, cropFiles])

  // Ctrl+V : colle des images / fichiers dans le dossier ouvert
  useEffect(() => {
    if (modal || cropper) return
    const h = (e) => {
      const files = [...(e.clipboardData?.files ?? [])]
      if (files.length && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
        e.preventDefault()
        importFiles(files)
      }
    }
    document.addEventListener('paste', h)
    return () => document.removeEventListener('paste', h)
  }, [modal, importFiles, cropper])

  if (err) return <><Link to="/projets" className="back"><Icon name="back" /> Projets</Link><p className="msg">{err}</p></>
  if (!data) return <p>Chargement…</p>
  const p = data.project

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
      onDragLeave={(e) => e.currentTarget.contains(e.relatedTarget) || setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); importFiles([...e.dataTransfer.files]) }}
    >
      <Link to="/projets" className="back"><Icon name="back" /> Projets</Link>
      <div className="hero" style={p.cover_url ? { backgroundImage: `linear-gradient(0deg,#0c0c0df5 8%,#0c0c0d33 70%),url(${p.cover_url})` } : undefined}>
        <div>
          <h1>{p.title}</h1>
          <div className="avatars">
            {data.members.map((m) => <span key={m.id} className="chip">{m.full_name || m.username}</span>)}
            {data.members.length === 0 && <span className="sub">Aucun membre ajouté</span>}
          </div>
        </div>
        {isBoss && (
          <div className="row">
            <button className="btn ghost" onClick={() => setModal({ kind: 'members' })}><Icon name="users" /> Membres</button>
            <button className="btn ghost" onClick={() => setModal({ kind: 'settings' })}><Icon name="edit" /> Réglages</button>
          </div>
        )}
      </div>

      <div className="crumbs">
        <a onClick={() => go(null)}>Racine</a>
        {chain.map((c) => <span key={c.id}> / <a onClick={() => go(c.id)}>{c.title}</a></span>)}
      </div>

      <div className="toolbar">
        <button className="btn small" onClick={() => setModal({ kind: 'item', type: 'folder' })}><Icon name="folder" size={16} /> Dossier</button>
        <button className="btn small" onClick={() => setModal({ kind: 'item', type: 'text' })}><Icon name="text" size={16} /> Note</button>
        <button className="btn small" onClick={() => setModal({ kind: 'item', type: 'task' })}><Icon name="task" size={16} /> Tâche</button>
        <button className="btn small" onClick={() => setModal({ kind: 'item', type: 'link' })}><Icon name="link" size={16} /> Lien</button>
        <label className="btn small">
          <Icon name="upload" size={16} /> Image / fichier
          <input type="file" multiple hidden onChange={(e) => { importFiles([...e.target.files]); e.target.value = '' }} />
        </label>
        <span className="hint">{uploading ? `Envoi de ${uploading} fichier(s)…` : 'Astuce : Ctrl+V ou glisse des fichiers ici'}</span>
      </div>

      {current.length === 0 && <div className="empty"><span className="tile big"><Icon name="folder" size={26} weight="duotone" /></span><strong>Dossier vide</strong><p>Ajoute un dossier, une note, une image… ou colle une image avec Ctrl+V.</p></div>}

      <div className="items">
        {current.map((i, idx) => (
          <div key={i.id} className={`item spot reveal t-${i.type}${i.done ? ' done' : ''}`} style={{ '--d': `${Math.min(idx, 10) * 40}ms` }}>
            <div className="item-core">
              {i.type === 'image' && (
                <div className="item-img" onClick={() => setModal({ kind: 'view', item: i })}>
                  <img src={i.url} alt={i.title} loading="lazy" />
                </div>
              )}
              <div className="item-body" onClick={() => i.type === 'folder' ? go(i.id) : i.type === 'text' ? setModal({ kind: 'item', type: 'text', item: i }) : undefined}>
                <div className="item-head">
                  {i.type === 'task' ? (
                    <input type="checkbox" checked={i.done} onChange={() => save({ ...i, done: !i.done })} onClick={(e) => e.stopPropagation()} aria-label="Tâche terminée" />
                  ) : (
                    <span className="tile"><Icon name={i.type} size={18} weight="duotone" /></span>
                  )}
                  <div className="item-head-text">
                    <span className="item-title">{i.title || TYPE_LABEL[i.type]}</span>
                    <small>{TYPE_LABEL[i.type]} · {new Date(i.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</small>
                  </div>
                </div>
                {(i.type === 'text' || i.type === 'task') && i.content && <p className="preview">{i.content}</p>}
                {i.type === 'link' && <a className="item-link" href={i.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>{i.url.replace(/^https?:\/\//, '')}</a>}
                {i.type === 'file' && <a className="item-link" href={i.url} target="_blank" rel="noreferrer" download onClick={(e) => e.stopPropagation()}>Télécharger le fichier</a>}
              </div>
              <div className="item-actions">
                {i.type !== 'text' && <button className="icon-btn" title="Modifier" onClick={() => setModal({ kind: 'item', type: i.type, item: i })}><Icon name="edit" size={16} /></button>}
                <button className="icon-btn" title="Supprimer" onClick={() => remove(i)}><Icon name="trash" size={16} /></button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {dragging && <div className="drag-overlay">Dépose tes fichiers pour les ajouter ici</div>}

      {modal?.kind === 'item' && <ItemForm type={modal.type} item={modal.item} onClose={() => setModal(null)} onSave={(f) => save({ ...f, done: modal.item?.done })} />}
      {modal?.kind === 'members' && <MembersModal project={p} current={data.members} token={token} onClose={() => setModal(null)} onDone={() => { setModal(null); load() }} />}
      {modal?.kind === 'settings' && <SettingsModal project={p} token={token} onClose={() => setModal(null)} onDone={() => { setModal(null); load() }} />}
      {modal?.kind === 'view' && (
        <div className="overlay" onClick={() => setModal(null)}>
          <img className="lightbox" src={modal.item.url} alt={modal.item.title} />
        </div>
      )}
      {cropper}
    </div>
  )
}
