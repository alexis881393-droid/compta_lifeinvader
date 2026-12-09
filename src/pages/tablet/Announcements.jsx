import { useCallback, useEffect, useState } from 'react'
import { Plus, PushPin, Eye, EyeSlash, PencilSimple, Megaphone, ArrowClockwise } from '@phosphor-icons/react'
import { supabase } from '../../lib/supabase'
import Modal from '../../components/Modal'
import ImageDrop from '../../components/ImageDrop'
import { ask } from '../../lib/dialog'

const saveArgs = (token, a, over = {}) => ({
  p_token: token, p_id: a.id, p_title: a.title, p_body: a.body, p_image: a.image_url, p_label: a.button_label,
  p_kind: a.button_kind, p_target: a.button_target, p_pinned: a.pinned, p_active: a.active, ...over,
})

export const TAB_TARGETS = [['home', 'Magazines'], ['saved', 'Favoris'], ['profile', 'Profil']]
const KINDS = [['none', 'Pas de bouton'], ['magazine', 'Ouvrir un magazine'], ['tab', 'Aller sur une page de la tablette'], ['link', 'Lien externe']]
const DEFAULT_LABEL = { magazine: 'Lire le magazine', tab: 'Y aller', link: 'En savoir plus' }

function AnnouncementForm({ item, token, mags, onClose, onDone }) {
  const [f, setF] = useState({
    title: item.title ?? '', body: item.body ?? '', image: item.image_url ?? '',
    kind: item.button_kind ?? 'none', target: item.button_target ?? '', label: item.button_label ?? '',
    pinned: item.pinned ?? false, active: item.active ?? true,
  })
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  async function save(active) {
    setErr('')
    if (f.kind !== 'none' && !f.target) return setErr('Choisis la destination du bouton.')
    const { error } = await supabase.rpc('announcement_save', {
      p_token: token, p_id: item.id ?? null, p_title: f.title, p_body: f.body, p_image: f.image || null,
      p_label: f.kind === 'none' ? '' : (f.label || DEFAULT_LABEL[f.kind]), p_kind: f.kind,
      p_target: f.kind === 'none' ? null : f.target, p_pinned: f.pinned, p_active: active,
    })
    if (error) return setErr(error.message === 'titre_requis' ? 'Ajoute un titre.' : error.message)
    onDone()
  }
  async function del() {
    if (!await ask(`Supprimer l'annonce « ${item.title} » ?`)) return
    const { error } = await supabase.rpc('announcement_delete', { p_token: token, p_id: item.id })
    if (error) return setErr(error.message)
    onDone()
  }

  return (
    <Modal title={item.id ? 'Modifier l’annonce' : 'Nouvelle annonce'} onClose={onClose} wide>
      <form className="form" onSubmit={(e) => { e.preventDefault(); save(item.id ? f.active : true) }}>
        <label>Titre<input value={f.title} onChange={set('title')} placeholder="Ex : BOOST Vol 2 est disponible !" required autoFocus /></label>
        <label>Texte<textarea rows={3} value={f.body} onChange={set('body')} placeholder="Ex : Le nouveau numéro tuning est en kiosque, 24 pages de préparations folles." /></label>
        <label>Image (facultatif)</label>
        <ImageDrop value={f.image} onChange={(v) => setF((s) => ({ ...s, image: v }))} crop={{ preset: 'l169', title: 'Image de l’annonce' }} />
        <div className="two">
          <label>Bouton
            <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value, target: '' })}>
              {KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          {f.kind !== 'none' && <label>Texte du bouton<input value={f.label} onChange={set('label')} placeholder={DEFAULT_LABEL[f.kind]} /></label>}
        </div>
        {f.kind === 'magazine' && (
          <label>Magazine
            <select value={f.target} onChange={set('target')}>
              <option value="">Choisir…</option>
              {mags.map((m) => <option key={m.id} value={m.id}>{m.title}{m.status !== 'published' ? ' (brouillon)' : ''}</option>)}
            </select>
          </label>
        )}
        {f.kind === 'tab' && (
          <label>Page
            <select value={f.target} onChange={set('target')}>
              <option value="">Choisir…</option>
              {TAB_TARGETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
        )}
        {f.kind === 'link' && <label>Adresse du lien<input value={f.target} onChange={set('target')} placeholder="https://…" /></label>}
        <label className="check"><input type="checkbox" checked={f.pinned} onChange={set('pinned')} /> <span>Épingler en haut (grande annonce « À la une »)</span></label>
        {err && <p className="msg">{err}</p>}
        <div className="editor-actions">
          {item.id && <button type="button" className="btn danger" onClick={del}>Supprimer</button>}
          <span className="grow" />
          {item.id && item.active && <button type="button" className="btn ghost" onClick={() => save(false)}><EyeSlash size={18} /> Dépublier</button>}
          {item.id && !item.active && <button type="button" className="btn ghost" onClick={() => save(true)}><ArrowClockwise size={18} /> Republier comme nouvelle</button>}
          {!item.id && <button type="button" className="btn ghost" onClick={() => save(false)}>Enregistrer sans publier</button>}
          <button className="btn">{item.id ? 'Enregistrer' : 'Publier'}</button>
        </div>
      </form>
    </Modal>
  )
}

export default function Announcements({ token }) {
  const [list, setList] = useState(null)
  const [mags, setMags] = useState([])
  const [err, setErr] = useState('')
  const [edit, setEdit] = useState(null)
  const load = useCallback(async () => {
    const [a, p] = await Promise.all([
      supabase.rpc('announcement_list', { p_token: token }),
      supabase.rpc('publication_list', { p_token: token }),
    ])
    if (a.error) { setErr(a.error.message); setList([]) } else { setErr(''); setList(a.data ?? []) }
    setMags((p.data ?? []).filter((m) => m.kind === 'magazine'))
  }, [token])
  useEffect(() => { load() }, [load])

  async function toggle(e, a) {
    e.stopPropagation()
    const { error } = await supabase.rpc('announcement_save', saveArgs(token, a, { p_active: !a.active }))
    if (error) return setErr(error.message)
    load()
  }

  return (
    <>
      <div className="filters">
        <button className="btn" onClick={() => setEdit({})}><Plus size={18} /> Nouvelle annonce</button>
      </div>
      {err && <p className="msg">{err.includes('announcement_list') ? 'Installe d’abord supabase/annonces.sql dans Supabase (SQL Editor).' : `Erreur : ${err}`}</p>}
      {list && !err && list.length === 0 && (
        <div className="empty"><span className="tile big"><Megaphone size={26} weight="duotone" /></span><strong>Aucune annonce</strong><p>Annonce un nouveau magazine, un événement ou une nouveauté de Lifeinvader.</p></div>
      )}
      <div className="promo-grid spx-list">
        {list?.map((a) => (
          <article key={a.id} className={`spx-card spot${a.active ? '' : ' muted'}`} onClick={() => setEdit(a)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setEdit(a)}>
            <div className="spx-img" style={a.image_url ? { backgroundImage: `url(${a.image_url})` } : undefined} />
            <div className="spx-text">
              <strong>{a.pinned && <PushPin size={14} weight="fill" />} {a.title}</strong>
              {a.body && <p>{a.body}</p>}
              <small>{a.active ? <><Eye size={12} /> En ligne</> : <><EyeSlash size={12} /> Dépubliée</>}{a.button_kind !== 'none' && ` · bouton « ${a.button_label} »`}</small>
              <button className={`btn small${a.active ? ' ghost' : ''} ann-toggle`} onClick={(e) => toggle(e, a)}>
                {a.active ? <><EyeSlash size={14} /> Dépublier</> : <><ArrowClockwise size={14} /> Republier</>}
              </button>
            </div>
            <PencilSimple size={16} className="spx-edit" />
          </article>
        ))}
      </div>
      {edit && <AnnouncementForm item={edit} token={token} mags={mags} onClose={() => setEdit(null)} onDone={() => { setEdit(null); load() }} />}
    </>
  )
}
