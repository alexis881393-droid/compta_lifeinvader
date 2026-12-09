import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PaperPlaneRight, Phone, Copy, Check, ChatsCircle, UsersThree } from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'

const hm = (d) => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
const dayLabel = (d) => {
  const x = new Date(d)
  const t = new Date()
  const y = new Date(); y.setDate(t.getDate() - 1)
  if (x.toDateString() === t.toDateString()) return 'Aujourd’hui'
  if (x.toDateString() === y.toDateString()) return 'Hier'
  return x.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
}
const ERR = {
  message_vide: 'Écris un message avant d’envoyer.',
  message_trop_long: 'Message trop long (1000 caractères max).',
  trop_vite: 'Doucement ! Attends quelques secondes avant de renvoyer un message.',
}

function ContactCard({ c, i }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try { await navigator.clipboard.writeText(c.phone) } catch { /* presse-papiers indisponible */ }
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }
  return (
    <article className="lc-card" style={{ '--d': `${i * 60}ms` }}>
      <span className="lc-photo" style={c.photo_url ? { backgroundImage: `url(${c.photo_url})` } : undefined}>{!c.photo_url && c.name.charAt(0)}</span>
      <div className="lc-card-txt">
        <strong>{c.name}</strong>
        {c.service && <small>{c.service}</small>}
      </div>
      {c.phone && (
        <button className={`lc-phone${copied ? ' ok' : ''}`} onClick={copy} aria-label={`Copier le numéro de ${c.name}`}>
          <Phone size={16} weight="fill" />
          <b>{c.phone}</b>
          {copied ? <Check size={15} weight="bold" /> : <Copy size={15} />}
        </button>
      )}
    </article>
  )
}

export default function Contacts({ token, user, onUnread }) {
  const [data, setData] = useState(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [missing, setMissing] = useState(false)
  const box = useRef(null)
  const stick = useRef(true)

  const load = useCallback(async () => {
    const { data: d, error } = await supabase.rpc('pub_contacts', { p_token: token, p_seen: true })
    if (error) { if (/function|schema cache/i.test(error.message)) setMissing(true); return }
    setData((prev) => (JSON.stringify(prev) === JSON.stringify(d) ? prev : d))
    onUnread?.(0)
  }, [token, onUnread])

  useEffect(() => {
    load()
    const id = setInterval(() => { if (document.visibilityState === 'visible') load() }, 4000)
    return () => clearInterval(id)
  }, [load])

  // reste colle en bas tant que l'utilisateur n'est pas remonte lire l'historique
  useLayoutEffect(() => {
    const el = box.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [data?.messages])

  async function send(e) {
    e.preventDefault()
    const body = text.trim()
    if (!body || busy) return
    setBusy(true)
    setErr('')
    const { data: m, error } = await supabase.rpc('pub_contact_send', { p_token: token, p_body: body })
    setBusy(false)
    if (error) return setErr(ERR[error.message] || 'Envoi impossible pour le moment.')
    setText('')
    stick.current = true
    setData((d) => ({ ...(d || { cards: [] }), messages: [...(d?.messages || []), m] }))
  }

  const msgs = data?.messages ?? []
  const cards = data?.cards ?? []
  const me = user.display_name || user.username

  return (
    <div className="lc-wrap">
      <header className="lc-head">
        <img src="/brand/li-contacts-logo.png" alt="Life Contacts" draggable={false} />
      </header>

      <section className="lc-chat">
        <div className="lc-chat-top">
          <span className="lc-live"><i /> Lifeinvader</span>
        </div>
        <div className="lc-msgs" ref={box} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60 }}>
          {missing && <p className="lc-empty">Life Contacts arrive bientôt.</p>}
          {!missing && data && msgs.length === 0 && (
            <div className="lc-empty">
              <ChatsCircle size={40} weight="duotone" />
              <strong>Une question, une pub, un partenariat ?</strong>
              <p>Écris ton message, un membre de Lifeinvader te répondra.</p>
            </div>
          )}
          {msgs.map((m, i) => {
            const prev = msgs[i - 1]
            const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString()
            const head = newDay || !prev || prev.from_staff !== m.from_staff || prev.author !== m.author
            return (
              <div key={m.id} className="lc-row-wrap">
                {newDay && <span className="lc-day">{dayLabel(m.created_at)}</span>}
                <div className={`lc-row${m.from_staff ? ' staff' : ' mine'}${head ? ' head' : ''}`}>
                  <div className="lc-bubble">
                    {head && <b className="lc-author">{m.from_staff ? `${m.author || 'Lifeinvader'} · Lifeinvader` : me}</b>}
                    <p>{m.body}</p>
                    <time>{hm(m.created_at)}</time>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
        <form className="lc-send" onSubmit={send}>
          <textarea
            rows={1} value={text} maxLength={1000} placeholder="Écris ton message…" disabled={missing}
            onChange={(e) => { setText(e.target.value); setErr('') }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) send(e) }}
          />
          <button className="lc-go" disabled={busy || !text.trim() || missing} aria-label="Envoyer"><PaperPlaneRight size={20} weight="fill" /></button>
        </form>
        {err && <p className="lc-err">{err}</p>}
      </section>

      {cards.length > 0 && (
        <section className="lc-cards">
          <h2><UsersThree size={22} weight="duotone" /> Nos contacts</h2>
          <div className="lc-grid">{cards.map((c, i) => <ContactCard key={c.id} c={c} i={i} />)}</div>
        </section>
      )}
    </div>
  )
}
