import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PaperPlaneRight, ChatsCircle, Phone, MagnifyingGlass, ArrowLeft } from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'

const hm = (d) => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
const when = (d) => {
  const x = new Date(d)
  return x.toDateString() === new Date().toDateString() ? hm(d) : x.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}
const dayLabel = (d) => new Date(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
const nameOf = (u) => u?.display_name || u?.username || '?'
const missingFn = (e) => /function|schema cache/i.test(e?.message || '')

function Av({ u, size = 42 }) {
  return (
    <span className="ch-av" style={{ width: size, height: size, fontSize: size * 0.42, ...(u?.avatar_url ? { backgroundImage: `url(${u.avatar_url})` } : {}) }}>
      {!u?.avatar_url && nameOf(u).charAt(0)}
    </span>
  )
}

export default function Chat() {
  const { token, profile } = useAuth()
  const [threads, setThreads] = useState(null)
  const [sel, setSel] = useState(null)
  const [msgs, setMsgs] = useState(null)
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const box = useRef(null)
  const stick = useRef(true)

  const loadThreads = useCallback(async () => {
    const { data, error } = await supabase.rpc('chat_threads', { p_token: token })
    if (error) return setErr(missingFn(error) ? 'Installe d’abord supabase/contacts.sql dans le SQL Editor de Supabase.' : error.message)
    setThreads((p) => (JSON.stringify(p) === JSON.stringify(data) ? p : data))
  }, [token])

  const loadMsgs = useCallback(async (id) => {
    const { data, error } = await supabase.rpc('chat_messages', { p_token: token, p_thread: id })
    if (error) return
    setMsgs((p) => (JSON.stringify(p) === JSON.stringify(data) ? p : data))
  }, [token])

  useEffect(() => {
    loadThreads()
    const id = setInterval(() => { if (document.visibilityState === 'visible') loadThreads() }, 5000)
    return () => clearInterval(id)
  }, [loadThreads])

  useEffect(() => {
    if (!sel) return
    stick.current = true
    setMsgs(null)
    loadMsgs(sel)
    const id = setInterval(() => { if (document.visibilityState === 'visible') loadMsgs(sel) }, 3500)
    return () => clearInterval(id)
  }, [sel, loadMsgs])

  useLayoutEffect(() => {
    const el = box.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [msgs])

  async function send(e) {
    e.preventDefault()
    const body = text.trim()
    if (!body || busy || !sel) return
    setBusy(true)
    const { data, error } = await supabase.rpc('chat_send', { p_token: token, p_thread: sel, p_body: body })
    setBusy(false)
    if (error) return setErr(error.message === 'message_trop_long' ? 'Message trop long (1000 caractères max).' : 'Envoi impossible.')
    setErr('')
    setText('')
    stick.current = true
    setMsgs((m) => [...(m || []), data])
    loadThreads()
  }

  const cur = threads?.find((t) => t.id === sel)
  const shown = threads?.filter((t) => !q || `${t.user.display_name} ${t.user.username} ${t.user.phone}`.toLowerCase().includes(q.toLowerCase()))
  const me = profile?.full_name || profile?.username

  return (
    <>
      <header className="page-title">
        <span className="kicker">Life Contacts</span>
        <h1>Chat</h1>
      </header>
      {err && !threads && <div className="empty"><strong>{err}</strong></div>}
      {threads && (
        <div className={`ch-shell panel${sel ? ' has-sel' : ''}`}>
          <aside className="ch-list">
            <div className="ch-search">
              <MagnifyingGlass size={16} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un abonné" />
            </div>
            {threads.length === 0 && <p className="ch-none">Aucune conversation pour l’instant.</p>}
            {shown?.map((t) => (
              <button key={t.id} className={`ch-item${t.id === sel ? ' on' : ''}${t.unread ? ' unread' : ''}`} onClick={() => setSel(t.id)}>
                <Av u={t.user} />
                <span className="ch-item-txt">
                  <span className="ch-item-top"><strong>{nameOf(t.user)}</strong><time>{when(t.last_at)}</time></span>
                  <small>{t.last?.from_staff ? `${t.last.author === me ? 'Toi' : t.last.author} : ` : ''}{t.last?.body}</small>
                </span>
                {t.unread > 0 && <i className="ch-badge">{t.unread}</i>}
              </button>
            ))}
          </aside>

          <section className="ch-conv">
            {!cur && (
              <div className="ch-placeholder">
                <ChatsCircle size={46} weight="duotone" />
                <strong>Choisis une conversation</strong>
              </div>
            )}
            {cur && (
              <>
                <header className="ch-conv-head">
                  <button className="icon-btn ch-back" onClick={() => setSel(null)} aria-label="Retour"><ArrowLeft size={18} /></button>
                  <Av u={cur.user} size={44} />
                  <div>
                    <strong>{nameOf(cur.user)}</strong>
                    <small>@{cur.user.username}{cur.user.phone && <> · <Phone size={13} weight="fill" /> {cur.user.phone}</>}</small>
                  </div>
                </header>
                <div className="ch-msgs" ref={box} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60 }}>
                  {msgs?.map((m, i) => {
                    const prev = msgs[i - 1]
                    const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString()
                    const head = newDay || prev.from_staff !== m.from_staff || prev.author !== m.author
                    return (
                      <div key={m.id}>
                        {newDay && <span className="lc-day">{dayLabel(m.created_at)}</span>}
                        <div className={`lc-row${m.from_staff ? ' mine' : ' staff'}${head ? ' head' : ''}`}>
                          <div className="lc-bubble">
                            {head && <b className="lc-author">{m.from_staff ? (m.author === me ? 'Toi' : m.author) : nameOf(cur.user)}</b>}
                            <p>{m.body}</p>
                            <time>{hm(m.created_at)}</time>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
                <form className="lc-send" onSubmit={send}>
                  <textarea rows={1} value={text} maxLength={1000} placeholder={`Répondre à ${nameOf(cur.user)}…`}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) send(e) }} />
                  <button className="lc-go" disabled={busy || !text.trim()} aria-label="Envoyer"><PaperPlaneRight size={20} weight="fill" /></button>
                </form>
                {err && <p className="lc-err">{err}</p>}
              </>
            )}
          </section>
        </div>
      )}
    </>
  )
}
