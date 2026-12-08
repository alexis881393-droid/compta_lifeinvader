import { useCallback, useEffect, useState } from 'react'
import { Star, Megaphone, Plus, PencilSimple, Eye, EyeSlash } from '@phosphor-icons/react'
import { supabase } from '../../lib/supabase'
import Modal from '../../components/Modal'
import ImageDrop from '../../components/ImageDrop'

const n = (v) => Number(v || 0).toLocaleString('fr-FR')

/* ---------------- Influenceurs ---------------- */
function InfluencerForm({ item, token, onClose, onDone }) {
  const [f, setF] = useState({
    name: item.name ?? '', handle: item.handle ?? '', avatar: item.avatar_url ?? '', bio: item.bio ?? '',
    followers: item.followers ?? 0, featured: item.featured ?? true, link: item.link ?? '',
  })
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  async function save(e) {
    e.preventDefault()
    const { error } = await supabase.rpc('influencer_save', {
      p_token: token, p_id: item.id ?? null, p_name: f.name, p_handle: f.handle.replace(/^@/, ''), p_avatar: f.avatar || null,
      p_bio: f.bio, p_followers: Math.max(0, Math.round(Number(f.followers) || 0)), p_featured: f.featured, p_link: f.link || null,
    })
    if (error) return setErr(error.message)
    onDone()
  }
  async function del() {
    if (!confirm(`Supprimer ${item.name} ?`)) return
    const { error } = await supabase.rpc('influencer_delete', { p_token: token, p_id: item.id })
    if (error) return setErr(error.message)
    onDone()
  }

  return (
    <Modal title={item.id ? 'Modifier l’influenceur' : 'Nouvel influenceur'} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label>Photo de profil</label>
        <ImageDrop value={f.avatar} onChange={(v) => setF((s) => ({ ...s, avatar: v }))} crop={{ aspect: 3 / 4, title: 'Photo de l’influenceur (portrait 3:4)' }} />
        <label>Nom<input value={f.name} onChange={set('name')} placeholder="Ex : Poppy Mitchell" required autoFocus /></label>
        <label>Pseudo Lifeinvader<input value={f.handle} onChange={set('handle')} placeholder="Ex : poppy_mitchell" /></label>
        <label>Stalkers (abonnés)<input type="number" min="0" value={f.followers} onChange={set('followers')} /></label>
        <label>Description courte<textarea rows={2} value={f.bio} onChange={set('bio')} placeholder="Ex : Actrice, icône de Vinewood" /></label>
        <label className="check"><input type="checkbox" checked={f.featured} onChange={set('featured')} /> <span>Afficher en vedette sur la tablette</span></label>
        {err && <p className="msg">{err}</p>}
        <div className="editor-actions">
          {item.id && <button type="button" className="btn danger" onClick={del}>Supprimer</button>}
          <span className="grow" />
          <button className="btn">Enregistrer</button>
        </div>
      </form>
    </Modal>
  )
}

export function Influencers({ token }) {
  const [list, setList] = useState(null)
  const [edit, setEdit] = useState(null)
  const load = useCallback(() =>
    supabase.from('influencers').select('*').order('followers', { ascending: false }).then(({ data }) => setList(data ?? [])), [])
  useEffect(() => { load() }, [load])

  return (
    <>
      <div className="filters">
        <p className="sub" style={{ margin: 0 }}>Les influenceurs « en vedette » s'affichent dans la colonne de gauche de la tablette.</p>
        <button className="btn" onClick={() => setEdit({})}><Plus size={18} /> Ajouter un influenceur</button>
      </div>
      {list && list.length === 0 && (
        <div className="empty"><span className="tile big"><Star size={26} weight="duotone" /></span><strong>Aucun influenceur</strong><p>Ajoute les personnalités que Lifeinvader met en avant.</p></div>
      )}
      <div className="promo-grid">
        {list?.map((i) => (
          <article key={i.id} className={`infl-card spot${i.featured ? '' : ' muted'}`} onClick={() => setEdit(i)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setEdit(i)}>
            <span className="infl-avatar" style={i.avatar_url ? { backgroundImage: `url(${i.avatar_url})` } : undefined}>{!i.avatar_url && i.name.charAt(0)}</span>
            <div className="infl-text">
              <strong>{i.name}</strong>
              <small>{i.handle ? `@${i.handle}` : 'Sans pseudo'}</small>
              <span>{n(i.followers)} stalkers</span>
            </div>
            <span className="infl-state" title={i.featured ? 'En vedette' : 'Masqué'}>{i.featured ? <Eye size={16} /> : <EyeSlash size={16} />}</span>
          </article>
        ))}
      </div>
      {edit && <InfluencerForm item={edit} token={token} onClose={() => setEdit(null)} onDone={() => { setEdit(null); load() }} />}
    </>
  )
}

/* ---------------- Publicites ---------------- */
function AdForm({ item, token, count, onClose, onDone }) {
  const [f, setF] = useState({
    brand: item.brand ?? '', image: item.image_url ?? '', caption: item.caption ?? '',
    stalkers: item.stalkers ?? 0, active: item.active ?? true, position: item.position ?? count + 1,
  })
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  async function save(e) {
    e.preventDefault()
    const { error } = await supabase.rpc('ad_save', {
      p_token: token, p_id: item.id ?? null, p_brand: f.brand, p_image: f.image || null, p_caption: f.caption,
      p_stalkers: Math.max(0, Math.round(Number(f.stalkers) || 0)), p_active: f.active, p_position: Number(f.position) || 0,
    })
    if (error) return setErr(error.message)
    onDone()
  }
  async function del() {
    if (!confirm(`Supprimer l'encart ${item.brand} ?`)) return
    const { error } = await supabase.rpc('ad_delete', { p_token: token, p_id: item.id })
    if (error) return setErr(error.message)
    onDone()
  }

  return (
    <Modal title={item.id ? 'Modifier l’encart' : 'Nouvel encart publicitaire'} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label>Marque / annonceur<input value={f.brand} onChange={set('brand')} placeholder="Ex : Elitas Travel" required autoFocus /></label>
        <label>Visuel de la pub</label>
        <ImageDrop value={f.image} onChange={(v) => setF((s) => ({ ...s, image: v }))} crop={{ title: 'Visuel de la pub' }} />
        <label>Texte sous le visuel<input value={f.caption} onChange={set('caption')} placeholder="Ex : 10 % de réduction sur ton prochain achat." /></label>
        <div className="two">
          <label>Stalkers de la marque<input type="number" min="0" value={f.stalkers} onChange={set('stalkers')} /></label>
          <label>Ordre d'affichage<input type="number" value={f.position} onChange={set('position')} /></label>
        </div>
        <label className="check"><input type="checkbox" checked={f.active} onChange={set('active')} /> <span>Encart actif sur la tablette</span></label>
        {err && <p className="msg">{err}</p>}
        <div className="editor-actions">
          {item.id && <button type="button" className="btn danger" onClick={del}>Supprimer</button>}
          <span className="grow" />
          <button className="btn">Enregistrer</button>
        </div>
      </form>
    </Modal>
  )
}

export function Ads({ token }) {
  const [list, setList] = useState(null)
  const [err, setErr] = useState('')
  const [edit, setEdit] = useState(null)
  const load = useCallback(async () => {
    try {
      const { data, error } = await supabase.rpc('ad_list', { p_token: token })
      if (error) throw error
      const rows = typeof data === 'string' ? JSON.parse(data) : data
      setList(Array.isArray(rows) ? rows : [])
      setErr('')
    } catch (e) {
      setErr(e?.message || String(e))
      setList([])
    }
  }, [token])
  useEffect(() => { load() }, [load])

  return (
    <>
      <div className="filters">
        <p className="sub" style={{ margin: 0 }}>Les encarts actifs s'affichent dans la colonne « Sponsorisé » à droite de la tablette.</p>
        <button className="btn" onClick={() => setEdit({})}><Plus size={18} /> Nouvel encart</button>
      </div>
      {err && <p className="msg">Impossible de charger les publicités : {err} <button className="btn small ghost" onClick={load}>Réessayer</button></p>}
      {list === null && <div className="promo-grid spx-list">{[0, 1, 2].map((i) => <div key={i} className="spx-card skeleton" style={{ height: 112 }} />)}</div>}
      {list && list.length === 0 && (
        <div className="empty"><span className="tile big"><Megaphone size={26} weight="duotone" /></span><strong>Aucune publicité</strong><p>Vends des encarts aux entreprises de la ville et ajoute-les ici.</p></div>
      )}
      <div className="promo-grid spx-list">
        {list?.map((a) => (
          <article key={a.id} className={`spx-card spot${a.active ? '' : ' muted'}`} onClick={() => setEdit(a)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setEdit(a)}>
            <div className="spx-img" style={a.image_url ? { backgroundImage: `url(${a.image_url})` } : undefined} />
            <div className="spx-text">
              <strong>{a.brand}</strong>
              {a.caption && <p>{a.caption}</p>}
              <small>{a.active ? 'Actif' : 'Désactivé'} · ordre {a.position}</small>
            </div>
            <PencilSimple size={16} className="spx-edit" />
          </article>
        ))}
      </div>
      {edit && <AdForm item={edit} token={token} count={list?.length ?? 0} onClose={() => setEdit(null)} onDone={() => { setEdit(null); load() }} />}
    </>
  )
}
