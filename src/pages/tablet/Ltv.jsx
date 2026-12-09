import { useCallback, useEffect, useState } from 'react'
import { Plus, Trash, ArrowUp, ArrowDown, Star, PencilSimple, FilmSlate, YoutubeLogo } from '@phosphor-icons/react'
import { supabase } from '../../lib/supabase'
import Modal from '../../components/Modal'
import ImageDrop from '../../components/ImageDrop'
import PublishBar, { liveState, StateTag } from '../../components/PublishBar'
import { LTV_CATS, ltvCat, youtubeId, ytThumb } from '../../lib/ltv'
import { ask } from '../../lib/dialog'

function EpisodesEditor({ list, onChange }) {
  const upd = (i, k, v) => onChange(list.map((e, j) => (j === i ? { ...e, [k]: v } : e)))
  const move = (i, d) => {
    const n = [...list]
    const j = i + d
    if (j < 0 || j >= n.length) return
    ;[n[i], n[j]] = [n[j], n[i]]
    onChange(n)
  }
  return (
    <div className="ep-edit">
      {list.map((e, i) => {
        const id = youtubeId(e.url)
        return (
          <div key={i} className="ep-row">
            <span className="ep-thumb" style={id ? { backgroundImage: `url(${ytThumb(id)})` } : undefined}>{!id && <YoutubeLogo size={22} />}<b>{i + 1}</b></span>
            <div className="ep-fields">
              <input value={e.title} onChange={(ev) => upd(i, 'title', ev.target.value)} placeholder={`Épisode ${i + 1} : titre`} />
              <input value={e.url} onChange={(ev) => upd(i, 'url', ev.target.value)} placeholder="Lien YouTube (https://youtu.be/…)" className={e.url && !id ? 'bad' : ''} />
            </div>
            <div className="ep-tools">
              <button type="button" className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Monter"><ArrowUp size={16} /></button>
              <button type="button" className="icon-btn" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label="Descendre"><ArrowDown size={16} /></button>
              <button type="button" className="icon-btn" onClick={() => onChange(list.filter((_, j) => j !== i))} aria-label="Retirer"><Trash size={16} /></button>
            </div>
          </div>
        )
      })}
      <button type="button" className="btn ghost" onClick={() => onChange([...list, { title: '', url: '' }])}><Plus size={16} /> Ajouter un épisode</button>
    </div>
  )
}

function SeriesForm({ item, token, onClose, onDone }) {
  const [f, setF] = useState({
    title: item.title ?? '', description: item.description ?? '', category: item.category ?? 'plus', cover: item.cover_url ?? '',
    featured: item.featured ?? false,
    episodes: item.episodes?.length ? item.episodes.map((e) => ({ title: e.title ?? '', url: e.youtube ? `https://youtu.be/${e.youtube}` : '' })) : [{ title: '', url: '' }],
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const state = item.id ? liveState(item.active, item.publish_at) : 'draft'

  // visible = false : brouillon ; at : date de mise en ligne (null = maintenant)
  async function save(visible, at = null) {
    setErr('')
    const eps = f.episodes.filter((x) => x.url.trim() || x.title.trim())
    const bad = eps.findIndex((x) => !youtubeId(x.url))
    if (bad >= 0) return setErr(`Épisode ${bad + 1} : lien YouTube invalide.`)
    if (!eps.length) return setErr('Ajoute au moins un épisode.')
    setBusy(true)
    const args = {
      p_token: token, p_id: item.id ?? null, p_title: f.title, p_description: f.description, p_category: f.category,
      p_cover: f.cover || null, p_episodes: eps.map((x, i) => ({ title: x.title.trim() || `Épisode ${i + 1}`, youtube: youtubeId(x.url) })),
      p_featured: f.featured, p_active: visible,
    }
    const { data: id, error } = await supabase.rpc('ltv_save', args)
    if (error) { setBusy(false); return setErr(error.message === 'titre_requis' ? 'Ajoute un titre.' : error.message.includes('ltv_save') ? 'Installe d’abord supabase/ltv.sql dans Supabase (SQL Editor).' : error.message) }
    if (visible && (at || state !== 'live')) {
      const r = await supabase.rpc('ltv_schedule', { p_token: token, p_id: id, p_at: at })
      if (r.error && at) {
        await supabase.rpc('ltv_save', { ...args, p_id: id, p_active: false }) // pas de mise en ligne surprise
        setBusy(false)
        return setErr(r.error.message.includes('ltv_schedule') ? 'Installe d’abord supabase/programmation.sql dans Supabase (SQL Editor) pour programmer.' : r.error.message)
      }
    }
    setBusy(false)
    onDone()
  }
  async function del() {
    if (!await ask(`Supprimer la série « ${item.title} » ?`)) return
    const { error } = await supabase.rpc('ltv_delete', { p_token: token, p_id: item.id })
    if (error) return setErr(error.message)
    onDone()
  }

  return (
    <Modal title={item.id ? 'Modifier la série' : 'Nouvelle série LTV+'} onClose={onClose} wide>
      <form className="form" onSubmit={(e) => e.preventDefault()}>
        <label>Catégorie</label>
        <div className="ltv-pick" role="radiogroup">
          {LTV_CATS.map((c) => (
            <button key={c.key} type="button" role="radio" aria-checked={f.category === c.key} className={f.category === c.key ? 'on' : ''} style={{ '--c': c.color }} onClick={() => setF({ ...f, category: c.key })}>
              <img src={c.logo} alt={c.label} draggable={false} />
            </button>
          ))}
        </div>
        <label>Titre de la série<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Ex : New Santos Street Racing" required /></label>
        <label>Description<textarea rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Ce que les abonnés vont regarder." /></label>
        <label>Épisodes (vidéos YouTube, dans l'ordre)</label>
        <EpisodesEditor list={f.episodes} onChange={(episodes) => setF((s) => ({ ...s, episodes }))} />
        <label>Image de la série (facultatif, sinon la miniature YouTube du 1er épisode)</label>
        <ImageDrop value={f.cover} onChange={(v) => setF((s) => ({ ...s, cover: v }))} crop={{ aspect: 16 / 9, title: 'Image de la série (16:9)' }} />
        <label className="check"><input type="checkbox" checked={f.featured} onChange={(e) => setF({ ...f, featured: e.target.checked })} /> <span>Mettre en vedette (grande vidéo en haut de LTV+, une seule à la fois)</span></label>
        {err && <p className="msg">{err}</p>}
        <PublishBar state={state} at={item.publish_at} busy={busy}
          onDraft={() => save(false)} onPublish={(at) => save(true, at)} onDelete={item.id ? del : null} />
      </form>
    </Modal>
  )
}

export default function Ltv({ token }) {
  const [list, setList] = useState(null)
  const [err, setErr] = useState('')
  const [edit, setEdit] = useState(null)
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('ltv_list', { p_token: token })
    if (error) { setErr(error.message); setList([]) } else { setErr(''); setList(data ?? []) }
  }, [token])
  useEffect(() => { load() }, [load])

  return (
    <>
      <div className="filters">
        <button className="btn" onClick={() => setEdit({})}><Plus size={18} /> Nouvelle série</button>
      </div>
      {err && <p className="msg">{err.includes('ltv_list') ? 'Installe d’abord supabase/ltv.sql dans Supabase (SQL Editor).' : `Erreur : ${err}`}</p>}
      {list && !err && !list.length && (
        <div className="empty"><span className="tile big"><FilmSlate size={26} weight="duotone" /></span><strong>Aucune série</strong><p>Ajoute une série, colle les liens YouTube de ses épisodes, et elle apparaît sur LTV+.</p></div>
      )}
      {LTV_CATS.map((c) => {
        const rows = (list ?? []).filter((s) => s.category === c.key)
        if (!rows.length) return null
        return (
          <section key={c.key} className="ltv-admin-sec">
            <img className="ltv-admin-logo" src={c.logo} alt={c.label} />
            <div className="ltv-admin-grid">
              {rows.map((s) => {
                const img = s.cover_url || ytThumb(s.episodes?.[0]?.youtube)
                return (
                  <article key={s.id} className={`ltv-admin-card${liveState(s.active, s.publish_at) === 'live' ? '' : ' muted'}`} onClick={() => setEdit(s)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setEdit(s)}>
                    <div className="ltv-admin-img" style={img ? { backgroundImage: `url(${img})` } : undefined}>
                      {s.featured && <span className="tag ok"><Star size={12} weight="fill" /> En vedette</span>}
                      {liveState(s.active, s.publish_at) !== 'live' && <StateTag state={liveState(s.active, s.publish_at)} at={s.publish_at} />}
                    </div>
                    <div className="ltv-admin-txt"><strong>{s.title}</strong><small>{s.episodes?.length ?? 0} épisode(s)</small></div>
                    <PencilSimple size={16} className="spx-edit" />
                  </article>
                )
              })}
            </div>
          </section>
        )
      })}
      {edit && <SeriesForm item={edit} token={token} onClose={() => setEdit(null)} onDone={() => { setEdit(null); load() }} />}
    </>
  )
}
