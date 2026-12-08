// LTV+ : categories fixes (logos dans public/brand) et outils YouTube
export const LTV_CATS = [
  { key: 'sport', label: 'LTV Sport', logo: '/brand/ltv-sport.png', color: '#1663e0' },
  { key: 'cinema', label: 'LTV Cinéma', logo: '/brand/ltv-cinema.png', color: '#f59a0b' },
  { key: 'plus', label: 'LTV+', logo: '/brand/ltv-plus.png', color: '#7a1fd8' },
  { key: 'kids', label: 'LTV Kids', logo: '/brand/ltv-kids.png', color: '#43b51f' },
]
export const ltvCat = (k) => LTV_CATS.find((c) => c.key === k)

// Accepte un lien YouTube (watch, youtu.be, shorts, embed, live) ou l'identifiant seul
export function youtubeId(input) {
  const s = String(input || '').trim()
  if (/^[\w-]{11}$/.test(s)) return s
  try {
    const u = new URL(s.startsWith('http') ? s : `https://${s}`)
    if (u.hostname.endsWith('youtu.be')) return u.pathname.slice(1, 12) || null
    const v = u.searchParams.get('v')
    if (v && /^[\w-]{11}$/.test(v)) return v
    const m = u.pathname.match(/\/(shorts|embed|live|v)\/([\w-]{11})/)
    return m ? m[2] : null
  } catch { return null }
}

export const ytThumb = (id, hq) => (id ? `https://i.ytimg.com/vi/${id}/${hq ? 'maxresdefault' : 'hqdefault'}.jpg` : null)

// Lecteur integre : youtube-nocookie, sans videos suggerees d'autres chaines
export function ytEmbed(id, { autoplay = true, mute = false, controls = true, loop = false, start = 0 } = {}) {
  const p = new URLSearchParams({
    autoplay: autoplay ? '1' : '0', mute: mute ? '1' : '0', controls: controls ? '1' : '0', rel: '0',
    modestbranding: '1', playsinline: '1', iv_load_policy: '3', enablejsapi: '1', fs: '1',
  })
  if (loop) { p.set('loop', '1'); p.set('playlist', id) }
  if (start) p.set('start', String(start))
  if (!controls) p.set('disablekb', '1')
  return `https://www.youtube-nocookie.com/embed/${id}?${p}`
}

// Envoie une commande au lecteur YouTube (mute, unMute, playVideo...)
export function ytCommand(iframe, func, args = []) {
  iframe?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*')
}
