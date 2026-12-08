import { useCallback, useEffect, useMemo, useState } from 'react'
import { MagnifyingGlass, Copy, Check, Newspaper, BookOpenText, UserCirclePlus, CurrencyDollar, Hourglass, ArrowUp, ArrowDown, Trash, UploadSimple, Star, Megaphone, Crop, Plus } from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { money } from '../lib/perms'
import { uploadFile, isImage } from '../lib/upload'
import Modal from '../components/Modal'
import ImageDrop from '../components/ImageDrop'
import { useCropper, urlToFile, A4 } from '../components/Cropper'
import { Influencers, Ads } from './tablet/Promo'
import Announcements from './tablet/Announcements'

const fmtDate = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
const fmtDateTime = (d) => new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function statusOf(u) {
  if (u.suspended) return { key: 'suspended', label: 'Suspendu', cls: 'bad' }
  if (!u.sub_until) return { key: 'pending', label: 'En attente de paiement', cls: 'wait' }
  if (new Date(u.sub_until) > new Date()) return { key: 'active', label: `Actif jusqu'au ${fmtDateTime(u.sub_until)}`, cls: 'ok' }
  return { key: 'expired', label: `Expiré le ${fmtDate(u.sub_until)}`, cls: 'off' }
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
  const [weeks, setWeeks] = useState({})
  const [copied, setCopied] = useState(false)
  const link = `${window.location.origin}/public`

  const load = useCallback(async () => {
    const { data: d, error } = await supabase.rpc('sub_list', { p_token: token })
    if (error) setErr(error.message)
    else { setData(d); setErr('') }
  }, [token])
  useEffect(() => { load() }, [load])

  const users = useMemo(() => (data?.users ?? []).map((u) => ({ ...u, st: statusOf(u) })), [data])
  const counts = useMemo(() => {
    const c = { all: users.length, pending: 0, active: 0, expired: 0, suspended: 0 }
    users.forEach((u) => { c[u.st.key] += 1 })
    return c
  }, [users])
  const shown = users.filter((u) =>
    (filter === 'all' || u.st.key === filter) &&
    (!q || `${u.username} ${u.display_name} ${u.phone}`.toLowerCase().includes(q.toLowerCase())))
  const price = Number(data?.price ?? 0)

  async function activate(u) {
    const w = weeks[u.id] ?? 1
    if (!confirm(`Encaisser ${money(price * w)} pour ${w} semaine(s) d'abonnement de ${u.display_name || u.username} ?`)) return
    const { error } = await supabase.rpc('sub_activate', { p_token: token, p_user: u.id, p_weeks: w })
    if (error) return alert(error.message)
    load()
  }
  async function suspend(u) {
    await supabase.rpc('sub_set_suspended', { p_token: token, p_user: u.id, p_suspended: !u.suspended })
    load()
  }
  async function del(u) {
    if (!confirm(`Supprimer définitivement le compte de ${u.display_name || u.username} ?`)) return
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
        <Mini icon={Hourglass} label="En attente de paiement" value={counts.pending} />
        <Mini icon={CurrencyDollar} label="Encaissé cette semaine" value={money(data.week_revenue)} />
        <Mini icon={CurrencyDollar} label="Encaissé au total" value={money(data.total_revenue)} />
      </div>

      <div className="share">
        <div>
          <strong>Lien de la tablette publique</strong>
          <span>À donner aux joueurs. Prix actuel : {money(price)} par semaine (modifiable dans Réglages).</span>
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
          {[['all', 'Tous'], ['pending', 'En attente'], ['active', 'Actifs'], ['expired', 'Expirés'], ['suspended', 'Suspendus']].map(([k, l]) => (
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
              <span className={`tag ${u.st.cls}`}>{u.st.label}</span>
              <span className="sub-paid">{money(u.paid)}<small>payé au total</small></span>
              <div className="sub-actions">
                <select value={weeks[u.id] ?? 1} onChange={(e) => setWeeks({ ...weeks, [u.id]: Number(e.target.value) })} aria-label="Nombre de semaines">
                  {[1, 2, 3, 4, 8].map((w) => <option key={w} value={w}>{w} sem.</option>)}
                </select>
                <button className="btn small" onClick={() => activate(u)}>Encaisser {money(price * (weeks[u.id] ?? 1))}</button>
                <button className="btn small ghost" onClick={() => suspend(u)}>{u.suspended ? 'Réactiver' : 'Suspendre'}</button>
                {isBoss && <button className="icon-btn" title="Supprimer" onClick={() => del(u)}><Trash size={16} /></button>}
              </div>
            </div>
          ))}
        </div>
      )}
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
      try { return await uploadFile(f) } catch (e) { alert(`Envoi impossible (${f.name}) : ${e.message}`); return null } finally { setBusy((n) => n - 1) }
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
    } catch { alert('Impossible de recadrer cette page.') }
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

function Editor({ pub, token, cats, onClose, onDone }) {
  const [f, setF] = useState({
    title: pub.title ?? '', summary: pub.summary ?? '', cover: pub.cover_url ?? '',
    body: pub.body ?? '', pages: pub.pages ?? [], category: pub.category_id ?? '',
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target ? e.target.value : e })
  const isMag = pub.kind === 'magazine'

  async function save(status) {
    setBusy(true)
    setErr('')
    const { data: id, error } = await supabase.rpc('publication_save', {
      p_token: token, p_id: pub.id ?? null, p_kind: pub.kind, p_title: f.title, p_summary: f.summary,
      p_cover: f.cover || null, p_body: f.body, p_pages: f.pages, p_status: status,
    })
    if (error) { setBusy(false); return setErr(error.message === 'titre_requis' ? 'Ajoute un titre.' : error.message) }
    if (cats && String(f.category) !== String(pub.category_id ?? '')) {
      const r = await supabase.rpc('publication_set_category', { p_token: token, p_id: id, p_category: f.category ? Number(f.category) : null })
      if (r.error) { setBusy(false); return setErr(r.error.message.includes('publication_set_category') ? 'Installe supabase/categories.sql pour utiliser les catégories.' : r.error.message) }
    }
    setBusy(false)
    onDone()
  }
  async function del() {
    if (!confirm(`Supprimer « ${pub.title} » ?`)) return
    await supabase.rpc('publication_delete', { p_token: token, p_id: pub.id })
    onDone()
  }

  return (
    <Modal title={`${pub.id ? 'Modifier' : 'Nouveau'} ${isMag ? 'magazine' : 'article'}`} onClose={onClose} wide>
      <div className="form">
        <label>Titre<input value={f.title} onChange={set('title')} placeholder={isMag ? 'Ex : Lifeinvader Mag, édition de décembre' : 'Ex : Le maire répond à nos questions'} autoFocus /></label>
        {cats && (
          <label>Catégorie
            <select value={f.category} onChange={set('category')}>
              <option value="">Sans catégorie</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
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
        <div className="editor-actions">
          {pub.id && <button className="btn danger" onClick={del} disabled={busy}>Supprimer</button>}
          <span className="grow" />
          <button className="btn ghost" onClick={() => save('draft')} disabled={busy}>{pub.status === 'published' ? 'Dépublier' : 'Enregistrer en brouillon'}</button>
          <button className="btn" onClick={() => save('published')} disabled={busy}>{pub.status === 'published' ? 'Mettre à jour' : 'Publier sur la tablette'}</button>
        </div>
      </div>
    </Modal>
  )
}

const CAT_COLORS = ['#e3121a', '#ff7a1a', '#f5c400', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899', '#a3a3a3']

function CategoryForm({ cat, token, onClose, onDone }) {
  const [name, setName] = useState(cat.name ?? '')
  const [color, setColor] = useState(cat.color ?? CAT_COLORS[0])
  const [err, setErr] = useState('')
  async function save(e) {
    e.preventDefault()
    const { error } = await supabase.rpc('category_save', { p_token: token, p_id: cat.id ?? null, p_name: name, p_color: color, p_position: cat.position ?? null })
    if (error) return setErr(error.message === 'categorie_existe' ? 'Cette catégorie existe déjà.' : error.message === 'nom_requis' ? 'Donne un nom.' : error.message)
    onDone()
  }
  async function del() {
    if (!confirm(`Supprimer la catégorie « ${cat.name} » ? Les magazines concernés passent en « Sans catégorie ».`)) return
    const { error } = await supabase.rpc('category_delete', { p_token: token, p_id: cat.id })
    if (error) return setErr(error.message)
    onDone()
  }
  return (
    <Modal title={cat.id ? 'Modifier la catégorie' : 'Nouvelle catégorie'} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label>Nom<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex : Tuning, People, Mode…" required autoFocus /></label>
        <label>Couleur</label>
        <div className="cat-colors">
          {CAT_COLORS.map((c) => <button type="button" key={c} className={color === c ? 'on' : ''} style={{ background: c }} onClick={() => setColor(c)} aria-label={c} />)}
        </div>
        <div className="cat-preview"><span className="cat-chip" style={{ '--c': color }}>{name || 'Aperçu'}</span></div>
        {err && <p className="msg">{err}</p>}
        <div className="editor-actions">
          {cat.id && <button type="button" className="btn danger" onClick={del}>Supprimer</button>}
          <span className="grow" />
          <button className="btn">Enregistrer</button>
        </div>
      </form>
    </Modal>
  )
}

function Publications({ token }) {
  const [list, setList] = useState(null)
  const [err, setErr] = useState('')
  const [filter, setFilter] = useState('all')
  const [catFilter, setCatFilter] = useState('all')
  const [edit, setEdit] = useState(null)
  const [cats, setCats] = useState(null)
  const [catEdit, setCatEdit] = useState(null)
  const loadCats = useCallback(async () => {
    const { data, error } = await supabase.rpc('category_list', { p_token: token })
    setCats(error ? null : data ?? [])
  }, [token])
  useEffect(() => { loadCats() }, [loadCats])

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('publication_list', { p_token: token })
    if (error) setErr(error.message)
    else { setList(data); setErr('') }
  }, [token])
  useEffect(() => { load() }, [load])

  if (err) return <p className="msg">{`Erreur : ${err}. As-tu lancé supabase/tablette.sql ?`}</p>
  const shown = (list ?? []).filter((p) => p.kind === 'magazine' && (filter === 'all' || p.status === filter) &&
    (catFilter === 'all' || (catFilter === 'none' ? !p.category_id : String(p.category_id) === String(catFilter))))
  const catOf = (id) => cats?.find((c) => c.id === id)

  return (
    <>
      <section className="cat-panel">
        <div className="cat-panel-head">
          <strong>Catégories</strong>
          <span className="sub-inline">Elles servent de filtres sur la tablette.</span>
        </div>
        {cats === null ? (
          <p className="msg" style={{ margin: 0 }}>Installe <b>supabase/categories.sql</b> dans Supabase pour créer des catégories.</p>
        ) : (
          <div className="cat-list">
            {cats.map((c) => (
              <button key={c.id} className="cat-chip" style={{ '--c': c.color }} onClick={() => setCatEdit(c)} title="Modifier">
                {c.name}<i>{c.count}</i>
              </button>
            ))}
            <button className="cat-add" onClick={() => setCatEdit({})}><Plus size={16} /> Nouvelle catégorie</button>
          </div>
        )}
      </section>

      <div className="filters">
        <div className="chips">
          {[['all', 'Tous'], ['published', 'Publiés'], ['draft', 'Brouillons']].map(([k, l]) => (
            <button key={k} className={`chip-btn${filter === k ? ' on' : ''}`} onClick={() => setFilter(k)}>{l}</button>
          ))}
          {cats?.length > 0 && (
            <select className="cat-select" value={catFilter} onChange={(e) => setCatFilter(e.target.value)} aria-label="Filtrer par catégorie">
              <option value="all">Toutes les catégories</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              <option value="none">Sans catégorie</option>
            </select>
          )}
        </div>
        <div className="row">
          <button className="btn" onClick={() => setEdit({ kind: 'magazine' })}><BookOpenText size={18} /> Nouveau magazine</button>
        </div>
      </div>

      {list && shown.length === 0 && (
        <div className="empty">
          <span className="tile big"><BookOpenText size={26} weight="duotone" /></span>
          <strong>Rien à afficher</strong>
          <p>Monte un magazine page par page. Il n'apparaît sur la tablette qu'une fois publié.</p>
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
                <span className={`tag ${p.status === 'published' ? 'ok' : 'wait'}`}>{p.status === 'published' ? 'Publié' : 'Brouillon'}</span>
                {catOf(p.category_id) && <span className="cat-chip small" style={{ '--c': catOf(p.category_id).color }}>{catOf(p.category_id).name}</span>}
              </div>
              <strong>{p.title}</strong>
              {p.summary && <p>{p.summary}</p>}
              <small>{p.author ?? 'Rédaction'} · {p.status === 'published' && p.published_at ? `publié le ${fmtDate(p.published_at)}` : `modifié le ${fmtDate(p.updated_at)}`}{p.kind === 'magazine' ? ` · ${p.pages.length} page(s)` : ''}</small>
            </div>
          </article>
        ))}
      </div>

      {edit && <Editor pub={edit} token={token} cats={cats} onClose={() => setEdit(null)} onDone={() => { setEdit(null); load(); loadCats() }} />}
      {catEdit && <CategoryForm cat={catEdit} token={token} onClose={() => setCatEdit(null)} onDone={() => { setCatEdit(null); loadCats(); load() }} />}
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
        <p className="sub">Valide les paiements des abonnés et publie les magazines qu'ils liront sur leur tablette.</p>
      </header>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'subs'} className={tab === 'subs' ? 'on' : ''} onClick={() => setTab('subs')}><UserCirclePlus size={18} /> Abonnés</button>
        <button role="tab" aria-selected={tab === 'news'} className={tab === 'news' ? 'on' : ''} onClick={() => setTab('news')}><Megaphone size={18} /> Annonces</button>
        <button role="tab" aria-selected={tab === 'pubs'} className={tab === 'pubs' ? 'on' : ''} onClick={() => setTab('pubs')}><BookOpenText size={18} /> Magazines</button>
        <button role="tab" aria-selected={tab === 'infl'} className={tab === 'infl' ? 'on' : ''} onClick={() => setTab('infl')}><Star size={18} /> Influenceurs</button>
        <button role="tab" aria-selected={tab === 'ads'} className={tab === 'ads' ? 'on' : ''} onClick={() => setTab('ads')}><Megaphone size={18} /> Publicités</button>
      </div>
      {tab === 'subs' && <Subscribers token={token} isBoss={isBoss} />}
      {tab === 'news' && <Announcements token={token} />}
      {tab === 'pubs' && <Publications token={token} />}
      {tab === 'infl' && <Influencers token={token} />}
      {tab === 'ads' && <Ads token={token} />}
    </>
  )
}
