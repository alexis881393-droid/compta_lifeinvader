import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { MagnifyingGlass, Copy, Check, Newspaper, BookOpenText, UserCirclePlus, CurrencyDollar, Hourglass, ArrowUp, ArrowDown, Trash, UploadSimple, Star, Megaphone, Crop, FilmSlate, Gift, AddressBook, ClockCounterClockwise } from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { money } from '../lib/perms'
import { uploadFile, isImage } from '../lib/upload'
import Modal from '../components/Modal'
import ImageDrop from '../components/ImageDrop'
import { useCropper, urlToFile, A4 } from '../components/Cropper'
import { Influencers, Ads } from './tablet/Promo'
import Announcements from './tablet/Announcements'
import Ltv from './tablet/Ltv'
import ContactCards from './tablet/Contacts'
import SubHistory from './tablet/SubHistory'
import { UNIVERSES, universeOf } from '../lib/universes'
import PublishBar, { liveState, StateTag } from '../components/PublishBar'
import { MagazineReader } from '../public/TabletApp'
import { BOUQUETS, bouquetOf, priceOf, PERIODS, periodOf, periodPrice } from '../lib/bouquets'
import { ask, notify } from '../lib/dialog'

const fmtDate = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
const fmtDateTime = (d) => new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function statusOf(u) {
  if (u.suspended) return { key: 'suspended', label: 'Suspendu', cls: 'bad' }
  if (u.subs?.length) return { key: 'active', label: 'Actif', cls: 'ok' }
  if (u.wanted?.length) return { key: 'pending', label: 'Demande à encaisser', cls: 'wait' }
  if (u.sub_until) return { key: 'expired', label: `Expiré le ${fmtDate(u.sub_until)}`, cls: 'off' }
  return { key: 'none', label: 'Sans bouquet', cls: 'off' }
}

function Mini({ icon: Ico, label, value, accent }) {
  return (
    <div className={`mini spot${accent ? ' accent' : ''}`}>
      <span className="tile"><Ico size={20} weight="duotone" /></span>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
      </div>
    </div>
  )
}

/* ---------------- Abonnes ---------------- */
function Subscribers({ token, isBoss }) {
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('all')
  const [period, setPeriod] = useState({})
  const [pick, setPick] = useState({})
  const [copied, setCopied] = useState(false)
  const [hist, setHist] = useState(null)
  const link = `${window.location.origin}/public`

  const load = useCallback(async () => {
    const { data: d, error } = await supabase.rpc('sub_list', { p_token: token })
    if (error) setErr(error.message)
    else { setData(d); setErr('') }
  }, [token])
  useEffect(() => { load() }, [load])

  const users = useMemo(() => (data?.users ?? []).map((u) => ({ ...u, st: statusOf(u) })), [data])
  const counts = useMemo(() => {
    const c = { all: users.length, pending: 0, active: 0, expired: 0, suspended: 0, none: 0 }
    users.forEach((u) => { c[u.st.key] += 1 })
    return c
  }, [users])
  const shown = users.filter((u) =>
    (filter === 'all' || u.st.key === filter) &&
    (!q || `${u.username} ${u.display_name} ${u.phone}`.toLowerCase().includes(q.toLowerCase())))
  const prices = data?.prices
  const bqOf = (u) => pick[u.id] ?? u.wanted?.[0] ?? 'mag'
  const pOf = (u) => period[u.id] ?? 'week'
  const partnerOf = (u) => (data?.partners ?? []).find((p) => p.id === u.partner_id)
  const priceFor = (u, b, per) => Math.round(periodPrice(prices, b, per) * (1 - Number(partnerOf(u)?.discount || 0) / 100))
  async function setPartner(u, v) {
    const { error } = await supabase.rpc('sub_set_partner', { p_token: token, p_user: u.id, p_partner: v ? Number(v) : null })
    if (error) return notify(error.message.includes('sub_set_partner') ? 'Installe d’abord supabase/compta.sql dans Supabase (SQL Editor).' : error.message)
    load()
  }

  async function activate(u, gift) {
    const b = bouquetOf(bqOf(u))
    const per = periodOf(pOf(u))
    const who = u.display_name || u.username
    if (!await ask(gift
      ? `Offrir ${per.label} de ${b.label} à ${who} ? (gratuit, rien n'est compté dans la compta)`
      : `Encaisser ${money(priceFor(u, b.key, per.key))} pour ${per.label} de ${b.label} pour ${who} ?`)) return
    const { error } = await supabase.rpc('sub_activate_bouquet', { p_token: token, p_user: u.id, p_bouquet: b.key, p_period: per.key, p_gift: !!gift })
    if (error) return notify(error.message.includes('sub_activate_bouquet')
      ? 'Installe d’abord supabase/durees.sql dans Supabase (SQL Editor).' : error.message)
    load()
  }
  async function cancel(u, k) {
    if (!await ask(`Retirer le bouquet ${bouquetOf(k)?.label} à ${u.display_name || u.username} ? (pas de remboursement)`)) return
    const { error } = await supabase.rpc('sub_cancel_bouquet', { p_token: token, p_user: u.id, p_bouquet: k })
    if (error) return notify(error.message)
    load()
  }
  async function suspend(u) {
    await supabase.rpc('sub_set_suspended', { p_token: token, p_user: u.id, p_suspended: !u.suspended })
    load()
  }
  async function del(u) {
    if (!await ask(`Supprimer définitivement le compte de ${u.display_name || u.username} ?`)) return
    await supabase.rpc('sub_delete', { p_token: token, p_user: u.id })
    load()
  }
  function copy() {
    navigator.clipboard.writeText(link)
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  if (err) return <p className="msg">{err === 'interdit' ? "Tu n'as pas accès aux abonnés." : `Erreur : ${err}. As-tu lancé supabase/tablette.sql ?`}</p>
  if (!data) return <div className="mini-grid">{[0, 1, 2, 3].map((i) => <div key={i} className="mini skeleton" />)}</div>

  return (
    <>
      <div className="mini-grid">
        <Mini accent icon={UserCirclePlus} label="Abonnés actifs" value={counts.active} />
        <Mini icon={Hourglass} label="Demandes à encaisser" value={counts.pending} />
        <Mini icon={CurrencyDollar} label="Encaissé cette semaine" value={money(data.week_revenue)} />
        <Mini icon={CurrencyDollar} label="Encaissé au total" value={money(data.total_revenue)} />
      </div>

      <div className="share">
        <div>
          <strong>Lien de la tablette publique</strong>
          <span>À donner aux joueurs. Bouquets : {BOUQUETS.map((b) => `${b.label} ${money(priceOf(prices, b.key))}`).join(' · ')} par semaine, -10 % au mois, -30 % à l'an (modifiables dans Réglages).</span>
        </div>
        <code>{link}</code>
        <button className="btn small ghost" onClick={copy}>{copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copié' : 'Copier'}</button>
      </div>

      <div className="filters">
        <div className="search">
          <MagnifyingGlass size={18} />
          <input placeholder="Rechercher un pseudo, un nom, un numéro" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="chips">
          {[['all', 'Tous'], ['pending', 'Demandes'], ['active', 'Actifs'], ['none', 'Sans bouquet'], ['expired', 'Expirés'], ['suspended', 'Suspendus']].map(([k, l]) => (
            <button key={k} className={`chip-btn${filter === k ? ' on' : ''}`} onClick={() => setFilter(k)}>{l} <b>{counts[k]}</b></button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="empty">
          <span className="tile big"><UserCirclePlus size={26} weight="duotone" /></span>
          <strong>{users.length ? 'Aucun abonné dans ce filtre' : 'Aucun abonné pour le moment'}</strong>
          <p>{users.length ? 'Change de filtre ou de recherche.' : 'Les joueurs apparaissent ici dès qu’ils créent un compte sur la tablette publique.'}</p>
        </div>
      ) : (
        <div className="sub-list">
          {shown.map((u) => (
            <div key={u.id} className={`sub-row spot st-${u.st.key}`}>
              <span className="avatar">{(u.display_name || u.username).charAt(0)}</span>
              <div className="sub-id">
                <strong>{u.display_name || u.username}</strong>
                <small>@{u.username}{u.phone ? ` · ${u.phone}` : ''} · inscrit le {fmtDate(u.created_at)}</small>
              </div>
              <div className="sub-bq">
                {(u.subs ?? []).map((x) => (
                  <span key={x.bouquet} className="bq-chip on" style={{ '--c': bouquetOf(x.bouquet)?.color }} title={`Actif jusqu'au ${fmtDateTime(x.until)}`}>
                    {bouquetOf(x.bouquet)?.label} · {fmtDate(x.until)}
                    <button onClick={() => cancel(u, x.bouquet)} aria-label="Retirer">×</button>
                  </span>
                ))}
                {(u.wanted ?? []).map((k) => <span key={k} className="bq-chip ask" style={{ '--c': bouquetOf(k)?.color }}>Demande : {bouquetOf(k)?.label}</span>)}
                {!(u.subs ?? []).length && !(u.wanted ?? []).length && <span className="tag off">Sans bouquet</span>}
              </div>
              <span className="sub-paid">{money(u.paid)}<small>payé au total</small></span>
              <div className="sub-actions">
                <select value={bqOf(u)} onChange={(e) => setPick({ ...pick, [u.id]: e.target.value })} aria-label="Bouquet">
                  {BOUQUETS.map((b) => <option key={b.key} value={b.key}>{b.label}{u.wanted?.includes(b.key) ? ' (demandé)' : ''}</option>)}
                </select>
                {(data?.partners ?? []).length > 0 && (
                  <select value={u.partner_id ?? ''} onChange={(e) => setPartner(u, e.target.value)} aria-label="Partenaire" title="Partenaire : sa réduction s'applique">
                    <option value="">Sans partenaire</option>
                    {data.partners.map((p) => <option key={p.id} value={p.id}>{p.name} (−{p.discount} %)</option>)}
                  </select>
                )}
                <select value={pOf(u)} onChange={(e) => setPeriod({ ...period, [u.id]: e.target.value })} aria-label="Durée">
                  {PERIODS.map((p) => <option key={p.key} value={p.key}>{p.label}{p.off ? ` (−${Math.round(p.off * 100)} %)` : ''}</option>)}
                </select>
                <button className="btn small" onClick={() => activate(u)}>Encaisser {money(priceFor(u, bqOf(u), pOf(u)))}</button>
                <button className="btn small ghost" onClick={() => activate(u, true)} title="Activer gratuitement, sans rien compter dans la compta"><Gift size={15} weight="fill" /> Offrir</button>
                <button className="btn small ghost" onClick={() => setHist(u)} title="Voir et corriger ses abonnements"><ClockCounterClockwise size={15} /> Historique</button>
                <button className="btn small ghost" onClick={() => suspend(u)}>{u.suspended ? 'Réactiver' : 'Suspendre'}</button>
                {isBoss && <button className="icon-btn" title="Supprimer" onClick={() => del(u)}><Trash size={16} /></button>}
              </div>
            </div>
          ))}
        </div>
      )}
      {hist && <SubHistory token={token} user={hist} onClose={() => setHist(null)} onChange={load} />}
    </>
  )
}

/* ---------------- Publications ---------------- */
function PagesEditor({ pages, onChange }) {
  const [busy, setBusy] = useState(0)
  const { cropFiles, cropper } = useCropper()
  const opts = { aspect: A4, title: 'Page du magazine (A4)', hint: 'Le cadre est au format A4, comme une vraie page.' }
  const upload = async (files) => {
    setBusy((n) => n + files.length)
    const urls = await Promise.all(files.map(async (f) => {
      try { return await uploadFile(f) } catch (e) { notify(`Envoi impossible (${f.name}) : ${e.message}`); return null } finally { setBusy((n) => n - 1) }
    }))
    return urls.filter(Boolean)
  }
  async function add(files) {
    const list = [...files].filter(isImage)
    if (!list.length) return
    const ready = await cropFiles(list, opts)
    if (!ready.length) return
    const urls = await upload(ready)
    onChange([...pages, ...urls])
  }
  async function recrop(i) {
    try {
      const f = await urlToFile(pages[i])
      const [out] = await cropFiles([f], opts)
      if (!out || out === f) return
      const [url] = await upload([out])
      if (url) onChange(pages.map((u, k) => (k === i ? url : u)))
    } catch { notify('Impossible de recadrer cette page.') }
  }
  const move = (i, d) => {
    const n = [...pages]
    const j = i + d
    if (j < 0 || j >= n.length) return
    ;[n[i], n[j]] = [n[j], n[i]]
    onChange(n)
  }
  return (
    <div>
      <div className="pages-grid">
        {pages.map((u, i) => (
          <div key={u + i} className="page-thumb">
            <img src={u} alt={`Page ${i + 1}`} />
            <span className="page-num">{i + 1}</span>
            <div className="page-tools">
              <button type="button" className="icon-btn" onClick={() => move(i, -1)} title="Avancer"><ArrowUp size={14} /></button>
              <button type="button" className="icon-btn" onClick={() => move(i, 1)} title="Reculer"><ArrowDown size={14} /></button>
              <button type="button" className="icon-btn" onClick={() => recrop(i)} title="Recadrer"><Crop size={14} /></button>
              <button type="button" className="icon-btn" onClick={() => onChange(pages.filter((_, k) => k !== i))} title="Retirer"><Trash size={14} /></button>
            </div>
          </div>
        ))}
        <label className="page-add" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add(e.dataTransfer.files) }}>
          <UploadSimple size={22} />
          <span>{busy ? `Envoi de ${busy}…` : 'Ajouter des pages'}</span>
          <input type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = '' }} />
        </label>
      </div>
      {cropper}
      <p className="hint-line">Format des pages : A4 portrait, 1240 × 1754 px (ratio 1:1,414), comme la couverture. Chaque image ajoutée passe par le recadrage au format A4 (tu peux aussi garder l'originale). La couverture ci-dessus est la première page, puis chaque image est une page, affichées deux par deux. Sélectionne ou glisse plusieurs images d'un coup, et utilise les flèches pour changer l'ordre.</p>
    </div>
  )
}

function Editor({ pub, token, onClose, onDone }) {
  const [f, setF] = useState({
    title: pub.title ?? '', summary: pub.summary ?? '', cover: pub.cover_url ?? '',
    body: pub.body ?? '', pages: pub.pages ?? [], universe: pub.universe ?? '',
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target ? e.target.value : e })
  const isMag = pub.kind === 'magazine'
  const state = pub.id ? liveState(pub.status === 'published', pub.published_at) : 'draft'

  const write = (status, id) => supabase.rpc('publication_save', {
    p_token: token, p_id: id ?? null, p_kind: pub.kind, p_title: f.title, p_summary: f.summary,
    p_cover: f.cover || null, p_body: f.body, p_pages: f.pages, p_status: status,
  })

  // at : null = publier maintenant (ou garder la date si deja en ligne), sinon date de mise en ligne
  async function save(status, at = null) {
    setBusy(true)
    setErr('')
    const fail = (m) => { setBusy(false); setErr(m) }
    const { data: id, error } = await write(status, pub.id)
    if (error) return fail(error.message === 'titre_requis' ? 'Ajoute un titre.' : error.message)
    if ((f.universe || '') !== (pub.universe || '')) {
      const r = await supabase.rpc('publication_set_universe', { p_token: token, p_id: id, p_universe: f.universe || null })
      if (r.error) return fail(r.error.message.includes('publication_set_universe') ? 'Installe supabase/univers.sql dans Supabase pour ranger les magazines par univers.' : r.error.message)
    }
    if (status === 'published' && (at || state !== 'live')) {
      const r = await supabase.rpc('publication_schedule', { p_token: token, p_id: id, p_at: at })
      if (r.error && at) {
        await write('draft', id) // pas de mise en ligne surprise si la programmation echoue
        return fail(r.error.message.includes('publication_schedule') ? 'Installe d’abord supabase/programmation.sql dans Supabase (SQL Editor) pour programmer.' : r.error.message)
      }
    }
    setBusy(false)
    onDone()
  }
  async function del() {
    if (!await ask(`Supprimer « ${pub.title} » ?`)) return
    await supabase.rpc('publication_delete', { p_token: token, p_id: pub.id })
    onDone()
  }

  return (
    <Modal title={`${pub.id ? 'Modifier' : 'Nouveau'} ${isMag ? 'magazine' : 'article'}`} onClose={preview ? () => {} : onClose} wide>
      <div className="form">
        <label>Titre<input value={f.title} onChange={set('title')} placeholder={isMag ? 'Ex : Lifeinvader Mag, édition de décembre' : 'Ex : Le maire répond à nos questions'} autoFocus /></label>
        {isMag && (
          <>
            <label>Univers du magazine</label>
            <div className="univ-pick" role="radiogroup" aria-label="Univers">
              {UNIVERSES.map((u) => (
                <button key={u.key} type="button" role="radio" aria-checked={f.universe === u.key} className={f.universe === u.key ? 'on' : ''}
                  style={{ '--c': u.color }} onClick={() => setF((s) => ({ ...s, universe: s.universe === u.key ? '' : u.key }))} title={u.label}>
                  <img src={u.icon} alt={u.label} draggable={false} />
                </button>
              ))}
            </div>
            {!f.universe && <p className="hint-line">Choisis un univers : sans univers, le magazine n'apparaît que dans la recherche et sur l'accueil.</p>}
          </>
        )}
        <label>Chapeau (court résumé affiché sur la tablette)<textarea rows={2} value={f.summary} onChange={set('summary')} /></label>
        <label>{isMag ? 'Couverture du magazine (première page)' : 'Image de couverture'}</label>
        <ImageDrop value={f.cover} onChange={(v) => setF((s) => ({ ...s, cover: v }))} crop={isMag ? { aspect: A4, title: 'Couverture du magazine (A4)' } : { preset: 'l169', title: 'Image de couverture' }} />
        {isMag ? (
          <><label>Pages du magazine</label><PagesEditor pages={f.pages} onChange={(p) => setF((s) => ({ ...s, pages: p }))} /></>
        ) : (
          <label>Texte de l'article (laisse une ligne vide entre deux paragraphes)<textarea rows={14} value={f.body} onChange={set('body')} /></label>
        )}
        {err && <p className="msg">{err}</p>}
        <PublishBar state={state} at={pub.published_at} busy={busy}
          onDraft={() => save('draft')} onPublish={(at) => save('published', at)}
          onPreview={isMag ? () => setPreview(true) : null} onDelete={pub.id ? del : null} />
      </div>
      {preview && createPortal(
        <div className="reader-preview">
          <MagazineReader preview pub={{ title: f.title || 'Sans titre', cover_url: f.cover || null, pages: f.pages }} onClose={() => setPreview(false)} />
        </div>, document.body)}
    </Modal>
  )
}

function Publications({ token }) {
  const [list, setList] = useState(null)
  const [err, setErr] = useState('')
  const [filter, setFilter] = useState('all')
  const [uniFilter, setUniFilter] = useState('all')
  const [edit, setEdit] = useState(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('publication_list', { p_token: token })
    if (error) setErr(error.message)
    else { setList(data); setErr('') }
  }, [token])
  useEffect(() => { load() }, [load])

  if (err) return <p className="msg">{`Erreur : ${err}. As-tu lancé supabase/tablette.sql ?`}</p>
  const shown = (list ?? []).filter((p) => p.kind === 'magazine' && (filter === 'all' || liveState(p.status === 'published', p.published_at) === filter) &&
    (uniFilter === 'all' || (uniFilter === 'none' ? !p.universe : p.universe === uniFilter)))
  const count = (k) => (list ?? []).filter((p) => p.kind === 'magazine' && (k === 'none' ? !p.universe : p.universe === k)).length

  return (
    <>
      <section className="univ-panel">
        <button className={`univ-chip all${uniFilter === 'all' ? ' on' : ''}`} onClick={() => setUniFilter('all')}>Tous<i>{(list ?? []).filter((p) => p.kind === 'magazine').length}</i></button>
        {UNIVERSES.map((u) => (
          <button key={u.key} className={`univ-chip${uniFilter === u.key ? ' on' : ''}`} style={{ '--c': u.color }} onClick={() => setUniFilter(u.key)} title={u.label}>
            <img src={u.icon} alt={u.label} draggable={false} /><i>{count(u.key)}</i>
          </button>
        ))}
        {count('none') > 0 && <button className={`univ-chip all${uniFilter === 'none' ? ' on' : ''}`} onClick={() => setUniFilter('none')}>Sans univers<i>{count('none')}</i></button>}
      </section>

      <div className="filters">
        <div className="chips">
          {[['all', 'Tous'], ['live', 'Publiés'], ['scheduled', 'Programmés'], ['draft', 'Brouillons']].map(([k, l]) => (
            <button key={k} className={`chip-btn${filter === k ? ' on' : ''}`} onClick={() => setFilter(k)}>{l}</button>
          ))}
        </div>
        <div className="row">
          <button className="btn" onClick={() => setEdit({ kind: 'magazine' })}><BookOpenText size={18} /> Nouveau magazine</button>
        </div>
      </div>

      {list && shown.length === 0 && (
        <div className="empty">
          <span className="tile big"><BookOpenText size={26} weight="duotone" /></span>
          <strong>Rien à afficher</strong>
          <p>Monte un magazine page par page. Il n'apparaît sur la tablette qu'une fois publié ou à sa date programmée.</p>
        </div>
      )}

      <div className="pub-grid">
        {!list && [0, 1, 2].map((i) => <div key={i} className="pub-card skeleton" style={{ minHeight: 280 }} />)}
        {shown.map((p, idx) => (
          <article key={p.id} className="pub-card spot reveal" style={{ '--d': `${Math.min(idx, 8) * 50}ms` }} onClick={() => setEdit(p)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setEdit(p)}>
            <div className="pub-cover" style={p.cover_url ? { backgroundImage: `url(${p.cover_url})` } : undefined}>
              <span className={`pub-kind k-${p.kind}`}>{p.kind === 'magazine' ? <BookOpenText size={14} /> : <Newspaper size={14} />}{p.kind === 'magazine' ? 'Magazine' : 'Article'}</span>
            </div>
            <div className="pub-body">
              <div className="row" style={{ gap: 6 }}>
                <StateTag state={liveState(p.status === 'published', p.published_at)} at={p.published_at} />
                {universeOf(p.universe) && <span className="cat-chip small" style={{ '--c': universeOf(p.universe).color }}>{universeOf(p.universe).label}</span>}
              </div>
              <strong>{p.title}</strong>
              {p.summary && <p>{p.summary}</p>}
              <small>{p.author ?? 'Rédaction'} · {liveState(p.status === 'published', p.published_at) === 'live' ? `publié le ${fmtDate(p.published_at)}` : `modifié le ${fmtDate(p.updated_at)}`}{p.kind === 'magazine' ? ` · ${p.pages.length} page(s)` : ''}</small>
            </div>
          </article>
        ))}
      </div>

      {edit && <Editor pub={edit} token={token} onClose={() => setEdit(null)} onDone={() => { setEdit(null); load() }} />}
    </>
  )
}

export default function Tablet() {
  const { token, isBoss } = useAuth()
  const [tab, setTab] = useState('subs')
  return (
    <>
      <header className="page-title">
        <span className="kicker">Tablette publique</span>
        <h1>Abonnés et publications</h1>
      </header>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'subs'} className={tab === 'subs' ? 'on' : ''} onClick={() => setTab('subs')}><UserCirclePlus size={18} /> Abonnés</button>
        <button role="tab" aria-selected={tab === 'news'} className={tab === 'news' ? 'on' : ''} onClick={() => setTab('news')}><Megaphone size={18} /> Annonces</button>
        <button role="tab" aria-selected={tab === 'pubs'} className={tab === 'pubs' ? 'on' : ''} onClick={() => setTab('pubs')}><BookOpenText size={18} /> Magazines</button>
        <button role="tab" aria-selected={tab === 'ltv'} className={tab === 'ltv' ? 'on' : ''} onClick={() => setTab('ltv')}><FilmSlate size={18} /> LTV+</button>
        <button role="tab" aria-selected={tab === 'infl'} className={tab === 'infl' ? 'on' : ''} onClick={() => setTab('infl')}><Star size={18} /> Influenceurs</button>
        <button role="tab" aria-selected={tab === 'ads'} className={tab === 'ads' ? 'on' : ''} onClick={() => setTab('ads')}><Megaphone size={18} /> Publicités</button>
        <button role="tab" aria-selected={tab === 'contacts'} className={tab === 'contacts' ? 'on' : ''} onClick={() => setTab('contacts')}><AddressBook size={18} /> Life Contacts</button>
      </div>
      {tab === 'subs' && <Subscribers token={token} isBoss={isBoss} />}
      {tab === 'news' && <Announcements token={token} />}
      {tab === 'pubs' && <Publications token={token} />}
      {tab === 'ltv' && <Ltv token={token} />}
      {tab === 'infl' && <Influencers token={token} />}
      {tab === 'ads' && <Ads token={token} />}
      {tab === 'contacts' && <ContactCards token={token} />}
    </>
  )
}
