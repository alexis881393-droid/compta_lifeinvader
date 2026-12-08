import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import Modal from '../components/Modal'
import ImageDrop from '../components/ImageDrop'
import Icon from '../components/Icon'

export default function Projects() {
  const { token, isBoss } = useAuth()
  const nav = useNavigate()
  const [list, setList] = useState(null)
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [cover, setCover] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    supabase.rpc('project_list', { p_token: token }).then(({ data, error }) => {
      if (error) setErr(error.message)
      else setList(data)
    })
  }, [token])

  async function create(e) {
    e.preventDefault()
    const { data, error } = await supabase.rpc('project_create', { p_token: token, p_title: title, p_cover: cover || null })
    if (error) return setErr(error.message)
    nav(`/projets/${data}`)
  }

  return (
    <>
      <div className="page-head">
        <header className="page-title">
          <span className="kicker">Rédaction</span>
          <h1>Projets</h1>
          <p className="sub">{isBoss ? 'Crée des projets et choisis qui y a accès.' : 'Les projets auxquels tu as accès.'}</p>
        </header>
        {isBoss && <button className="btn" onClick={() => setOpen(true)}><Icon name="plus" /> Nouveau projet</button>}
      </div>
      {err && <p className="msg">{err}</p>}
      {list && list.length === 0 && (
        <div className="empty">
          <span className="tile big"><Icon name="folder" size={26} weight="duotone" /></span>
          <strong>Aucun projet pour l'instant</strong>
          <p>{isBoss ? 'Clique sur « Nouveau projet » pour commencer.' : "Le patron ne t'a pas encore ajouté à un projet."}</p>
        </div>
      )}
      <div className="project-grid">
        {list?.map((p, idx) => (
          <article key={p.id} className="project-card spot tilt reveal" style={{ '--d': `${Math.min(idx, 8) * 60}ms` }} tabIndex={0} onClick={() => nav(`/projets/${p.id}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`/projets/${p.id}`)}>
            <div className="pc-core">
              <div className="cover" style={p.cover_url ? { backgroundImage: `url(${p.cover_url})` } : undefined}>
                {!p.cover_url && <span className="initial">{p.title.charAt(0)}</span>}
              </div>
              <div className="pc-meta">
                <div className="pc-text">
                  <strong>{p.title}</strong>
                  <span><Icon name="folder" size={14} /> {p.items_count} élément(s) <Icon name="users" size={14} /> {p.members_count}</span>
                </div>
                <span className="pc-go"><Icon name="go" size={18} weight="bold" /></span>
              </div>
            </div>
          </article>
        ))}
      </div>
      {open && (
        <Modal title="Nouveau projet" onClose={() => setOpen(false)}>
          <form onSubmit={create} className="form">
            <label>Titre<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex : Campagne été" required autoFocus /></label>
            <label>Image de couverture</label>
            <ImageDrop value={cover} onChange={setCover} crop={{ preset: 'l169', title: 'Image du projet' }} />
            <button className="btn">Créer le projet</button>
          </form>
        </Modal>
      )}
    </>
  )
}
