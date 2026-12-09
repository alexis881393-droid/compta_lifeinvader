import { useCallback, useEffect, useState } from 'react'
import { Plus, Handshake, Copy, Check, ArrowsClockwise, Trash, Link as LinkIcon, Percent, Package } from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { money } from '../lib/perms'
import { errText, fmtDay } from '../lib/compta'
import Modal from '../components/Modal'

const portalUrl = () => `${window.location.origin}/partenaire`

function useCopy() {
  const [done, setDone] = useState('')
  const copy = (txt, k) => { navigator.clipboard.writeText(txt); setDone(k); setTimeout(() => setDone(''), 1500) }
  return [done, copy]
}

function PartnerForm({ token, p, onClose, onSaved }) {
  const [f, setF] = useState({ name: p?.name ?? '', discount: p?.discount ?? 10, contact: p?.contact ?? '', note: p?.note ?? '', active: p?.active ?? true })
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  async function save(e) {
    e.preventDefault()
    const { data, error } = await supabase.rpc('partner_save', { p_token: token, p_id: p?.id ?? null, p_name: f.name, p_discount: Number(f.discount) || 0, p_contact: f.contact, p_note: f.note, p_active: f.active })
    if (error) return setErr(errText(error))
    onSaved(data)
  }
  return (
    <Modal title={p ? `Modifier ${p.name}` : 'Nouveau partenaire'} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label>Nom du partenaire<input value={f.name} onChange={set('name')} placeholder="Ex : Benny's Original Motorworks" required /></label>
        <label>Réduction sur les factures et les abonnements (%)<input type="number" min="0" max="100" step="0.5" value={f.discount} onChange={set('discount')} /></label>
        <label>Contact<input value={f.contact} onChange={set('contact')} placeholder="Nom, téléphone…" /></label>
        <label>Note interne<textarea rows={3} value={f.note} onChange={set('note')} /></label>
        <label className="check"><input type="checkbox" checked={f.active} onChange={set('active')} /> Partenaire actif</label>
        {err && <p className="msg">{err}</p>}
        <div className="row"><button className="btn">{p ? 'Enregistrer' : 'Créer et générer le code'}</button><button type="button" className="btn ghost" onClick={onClose}>Annuler</button></div>
      </form>
    </Modal>
  )
}

function Detail({ token, p, isBoss, onEdit, onChange }) {
  const [data, setData] = useState(null)
  const [done, copy] = useCopy()
  useEffect(() => {
    setData(null)
    supabase.rpc('partner_portal', { p_code: p.code }).then(({ data: d }) => setData(d ?? { invoices: [] }))
  }, [p.code, p.id])
  async function regen() {
    if (!confirm(`Générer un nouveau code pour ${p.name} ? L'ancien code ne marchera plus.`)) return
    const { error } = await supabase.rpc('partner_new_code', { p_token: token, p_id: p.id })
    if (error) return alert(errText(error))
    onChange()
  }
  async function del() {
    if (!confirm(`Supprimer le partenaire ${p.name} ? Ses factures restent enregistrées sans partenaire.`)) return
    const { error } = await supabase.rpc('partner_delete', { p_token: token, p_id: p.id })
    if (error) return alert(errText(error))
    onChange(true)
  }
  const inv = data?.invoices ?? []
  const open = inv.filter((i) => !i.done)
  const paid = inv.filter((i) => i.done)
  return (
    <section className="panel pt-detail">
      <header className="panel-head">
        <span className="tile"><Handshake size={20} weight="duotone" /></span>
        <div><h2>{p.name}</h2><p className="sub">{p.contact || 'Pas de contact'} · partenaire depuis le {fmtDay(p.created_at)}{!p.active ? ' · désactivé' : ''}</p></div>
        <button className="btn small ghost" onClick={onEdit}>Modifier</button>
        {isBoss && <button className="icon-btn" title="Supprimer" onClick={del}><Trash size={16} /></button>}
      </header>
      <div className="pt-code">
        <div><small>Code partenaire</small><strong>{p.code}</strong></div>
        <button className="btn small ghost" onClick={() => copy(p.code, 'code')}>{done === 'code' ? <Check size={15} /> : <Copy size={15} />} Code</button>
        <button className="btn small ghost" onClick={() => copy(`${portalUrl()}  Code : ${p.code}`, 'link')}>{done === 'link' ? <Check size={15} /> : <LinkIcon size={15} />} Lien de suivi</button>
        <button className="icon-btn" title="Nouveau code" onClick={regen}><ArrowsClockwise size={16} /></button>
      </div>
      <p className="hint-line">Lien à donner au partenaire : <code>{portalUrl()}</code>. Il y entre son code pour voir ses factures et l'avancement de ses commandes. Réduction appliquée : <b>{p.discount} %</b>.</p>
      {p.note && <p className="pt-note">{p.note}</p>}
      <h3 className="sec-title small">En cours ({open.length})</h3>
      {!data ? <div className="skeleton" style={{ height: 60, borderRadius: 12 }} /> : !open.length ? <p className="muted">Aucune commande en cours.</p> : (
        <div className="pt-list">{open.map((i) => (
          <div key={i.id} className="pt-row"><b className="inv-code">{i.code}</b><span>{i.label}</span><span className="tag wait">{i.statuses[i.status]}</span><span>{money(i.total)}{i.remaining > 0 && <small> · reste {money(i.remaining)}</small>}</span></div>
        ))}</div>
      )}
      <h3 className="sec-title small">Payées ({paid.length})</h3>
      {data && !paid.length ? <p className="muted">Aucune facture payée.</p> : (
        <div className="pt-list">{paid.map((i) => (
          <div key={i.id} className="pt-row"><b className="inv-code">{i.code}</b><span>{i.label}</span><span className="muted">{fmtDay(i.created_at)}</span><span>{money(i.total)}</span></div>
        ))}</div>
      )}
    </section>
  )
}

export default function Partners() {
  const { token, isBoss } = useAuth()
  const [list, setList] = useState(null)
  const [sel, setSel] = useState(null)
  const [edit, setEdit] = useState(null)
  const [err, setErr] = useState('')
  const load = useCallback(() => supabase.rpc('partner_list', { p_token: token }).then(({ data, error }) => {
    if (error) return setErr(errText(error))
    setList(data ?? [])
  }), [token])
  useEffect(() => { load() }, [load])
  const cur = list?.find((p) => p.id === sel)

  return (
    <>
      <header className="page-title">
        <span className="kicker">Compta</span>
        <h1>Partenaires</h1>
        <p className="sub">Les partenaires du Life ont une réduction sur toutes leurs factures et leurs abonnements tablette. Chacun a un code unique pour suivre ses factures et ses commandes en ligne.</p>
      </header>
      {err && <p className="msg" style={{ marginBottom: 16 }}>{err}</p>}
      <div className="row" style={{ marginBottom: 18 }}>
        <button className="btn" onClick={() => setEdit({})}><Plus size={16} /> Ajouter un partenaire</button>
      </div>
      {list && !list.length && <div className="empty"><strong>Aucun partenaire</strong><p>Ajoute un partenaire : son code de suivi est généré automatiquement.</p></div>}
      <div className="pt-layout">
        <div className="pt-grid">
          {list?.map((p) => (
            <button key={p.id} className={`pt-card${sel === p.id ? ' on' : ''}${p.active ? '' : ' dim'}`} onClick={() => setSel(p.id)}>
              <span className="pt-av">{p.name.charAt(0)}</span>
              <span className="pt-txt"><strong>{p.name}</strong><small>{p.code}</small></span>
              <span className="pt-badges">
                <span className="tag ok"><Percent size={11} weight="bold" /> {p.discount}</span>
                {p.open > 0 && <span className="tag wait"><Package size={11} /> {p.open}</span>}
              </span>
              <span className="pt-billed">{money(p.billed)} facturés</span>
            </button>
          ))}
        </div>
        {cur ? <Detail token={token} p={cur} isBoss={isBoss} onEdit={() => setEdit(cur)} onChange={(gone) => { if (gone) setSel(null); load() }} />
          : list?.length > 0 && <div className="empty pt-detail"><strong>Choisis un partenaire</strong><p>Son code, son lien de suivi et toutes ses factures s'affichent ici.</p></div>}
      </div>
      {edit && <PartnerForm token={token} p={edit.id ? edit : null} onClose={() => setEdit(null)} onSaved={(id) => { setEdit(null); setSel(id); load() }} />}
    </>
  )
}
