import { useCallback, useEffect, useState } from 'react'
import { Plus, Phone, ArrowUp, ArrowDown, EyeSlash, AddressBook } from '@phosphor-icons/react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthContext'
import Modal from '../../components/Modal'
import ImageDrop from '../../components/ImageDrop'
import { ask } from '../../lib/dialog'

const ERR = {
  employe_requis: 'Choisis un employé.',
  interdit: 'Seul le patron peut modifier les contacts.',
  introuvable: 'Ce contact n’existe plus.',
}
const say = (e) => (/function|schema cache/i.test(e.message) ? 'Installe d’abord supabase/contacts.sql dans le SQL Editor de Supabase.' : ERR[e.message] || e.message)

function CardForm({ item, members, token, onClose, onDone }) {
  const [f, setF] = useState({
    member: item.member_id ?? '', service: item.service ?? '', phone: item.phone ?? '',
    photo: item.photo_url ?? '', active: item.active ?? true,
  })
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  async function save(e) {
    e.preventDefault()
    const { error } = await supabase.rpc('contact_card_save', {
      p_token: token, p_id: item.id ?? null, p_member: f.member ? Number(f.member) : null,
      p_service: f.service, p_phone: f.phone, p_photo: f.photo || null, p_active: f.active,
    })
    if (error) return setErr(say(error))
    onDone()
  }
  async function del() {
    if (!await ask(`Supprimer la fiche de ${item.name} ?`)) return
    const { error } = await supabase.rpc('contact_card_delete', { p_token: token, p_id: item.id })
    if (error) return setErr(say(error))
    onDone()
  }

  return (
    <Modal title={item.id ? 'Modifier le contact' : 'Nouveau contact'} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label>Photo</label>
        <ImageDrop value={f.photo} onChange={(v) => setF((s) => ({ ...s, photo: v }))} crop={{ aspect: 1, round: true, title: 'Photo du contact' }} />
        <label>Employé
          <select value={f.member} onChange={set('member')} required autoFocus>
            <option value="">Choisir un employé</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </label>
        <label>Service<input value={f.service} onChange={set('service')} placeholder="Ex : Publicité et partenariats" /></label>
        <label>Numéro<input value={f.phone} onChange={set('phone')} placeholder="Ex : 555-0142" /></label>
        <label className="check"><input type="checkbox" checked={f.active} onChange={set('active')} /> <span>Afficher sur la tablette</span></label>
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

export default function ContactCards({ token }) {
  const { isBoss } = useAuth()
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const [edit, setEdit] = useState(null)

  const load = useCallback(async () => {
    const { data: d, error } = await supabase.rpc('contact_card_list', { p_token: token })
    if (error) return setErr(say(error))
    setData(d)
  }, [token])
  useEffect(() => { load() }, [load])

  async function move(c, dir) {
    const { error } = await supabase.rpc('contact_card_move', { p_token: token, p_id: c.id, p_dir: dir })
    if (error) return setErr(say(error))
    load()
  }

  const cards = data?.cards ?? []
  return (
    <>
      {isBoss && (
        <div className="filters">
          <button className="btn" onClick={() => setEdit({})} disabled={!data}><Plus size={18} /> Ajouter un contact</button>
        </div>
      )}
      {err && <p className="msg">{err}</p>}
      {data && cards.length === 0 && (
        <div className="empty"><span className="tile big"><AddressBook size={26} weight="duotone" /></span><strong>Aucun contact</strong><p>Ajoute les employés à afficher dans Life Contacts sur la tablette.</p></div>
      )}
      <div className="lc-admin">
        {cards.map((c, i) => (
          <article key={c.id} className={`lc-card admin${c.active ? '' : ' off'}`}>
            <span className="lc-photo" style={c.photo_url ? { backgroundImage: `url(${c.photo_url})` } : undefined}>{!c.photo_url && (c.name || '?').charAt(0)}</span>
            <div className="lc-card-txt">
              <strong>{c.name}</strong>
              <small>{c.service || 'Sans service'}</small>
              <span className="lc-num"><Phone size={14} weight="fill" /> {c.phone || 'Sans numéro'}</span>
            </div>
            {!c.active && <span className="tag off"><EyeSlash size={13} /> Masqué</span>}
            {isBoss && (
              <div className="lc-tools">
                <button className="icon-btn" onClick={() => move(c, -1)} disabled={i === 0} aria-label="Monter"><ArrowUp size={16} /></button>
                <button className="icon-btn" onClick={() => move(c, 1)} disabled={i === cards.length - 1} aria-label="Descendre"><ArrowDown size={16} /></button>
                <button className="btn small ghost" onClick={() => setEdit(c)}>Modifier</button>
              </div>
            )}
          </article>
        ))}
      </div>
      {edit && <CardForm item={edit} members={data.members} token={token} onClose={() => setEdit(null)} onDone={() => { setEdit(null); load() }} />}
    </>
  )
}
