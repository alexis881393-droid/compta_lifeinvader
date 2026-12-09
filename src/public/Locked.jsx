import { useEffect, useState } from 'react'
import { Crown, LockSimple, Play, ArrowRight, Sparkle } from '@phosphor-icons/react'
import { money } from '../lib/perms'
import { priceOf, separateTotal } from '../lib/bouquets'
import { LTV_CATS, ytThumb } from '../lib/ltv'

const cover = (s, hq) => s.cover_url || ytThumb(s.episodes?.[0]?.youtube, hq)

/* Mini ecran LTV+ affiche dans chaque appareil */
function Screen({ imgs, start, phone }) {
  const [i, setI] = useState(0)
  useEffect(() => {
    if (imgs.length < 2) return
    const id = setInterval(() => setI((x) => x + 1), 3200 + start * 500)
    return () => clearInterval(id)
  }, [imgs.length, start])
  const at = (k) => imgs.length ? imgs[(start + i + k) % imgs.length] : null
  return (
    <div className={`lk-screen${phone ? ' phone' : ''}`}>
      <div className="lk-scr-hero">
        {imgs.length > 0 && <img key={i} src={at(0)} alt="" draggable={false} />}
        <img className="lk-scr-logo" src="/brand/li-ltv.png" alt="" draggable={false} />
        <span className="lk-scr-play"><Play size={10} weight="fill" /> Lecture</span>
      </div>
      <div className="lk-scr-row">
        {[1, 2, 3, 4].slice(0, phone ? 2 : 4).map((k) => (
          <span key={k} style={at(k) ? { backgroundImage: `url(${at(k)})` } : undefined} />
        ))}
      </div>
      {!phone && <div className="lk-scr-row">{[5, 6, 7, 8].map((k) => <span key={k} style={at(k) ? { backgroundImage: `url(${at(k)})` } : undefined} />)}</div>}
    </div>
  )
}

/* Page LTV+ pour les non abonnes : vitrine facon chaine payante */
export function TvPromo({ list, prices, onSubscribe }) {
  const imgs = (list ?? []).map((s) => cover(s, true)).filter(Boolean)
  const save = separateTotal(prices) - priceOf(prices, 'full')
  return (
    <section className="lk-tv">
      <div className="lk-mosaic" aria-hidden>
        {imgs.slice(0, 12).map((src, k) => <img key={k} src={src} alt="" draggable={false} />)}
      </div>
      <div className="lk-copy">
        <img className="lk-logo" src="/brand/li-ltv.png" alt="LTV+" draggable={false} />
        <span className="lk-kicker"><LockSimple size={14} weight="fill" /> Réservé aux abonnés Life TV+</span>
        <h1>Toutes tes séries,<br />sur tous tes écrans.</h1>
        <p>Sport, cinéma, divertissement et programmes jeunesse : tout le catalogue Life TV+ en illimité, sur ordinateur, tablette et téléphone. Les nouveaux épisodes arrivent dès leur sortie.</p>
        <div className="lk-cats">{LTV_CATS.map((c) => <img key={c.key} src={c.logo} alt={c.label} title={c.label} draggable={false} />)}</div>
        <div className="lk-offer">
          <div className="lk-price"><strong>{money(priceOf(prices, 'tv'))}</strong><span>par semaine</span></div>
          <button className="lk-cta" onClick={onSubscribe}>Je m'abonne <ArrowRight size={18} weight="bold" /></button>
        </div>
        <p className="lk-full"><Crown size={16} weight="fill" /> Ou tout Lifeinvader avec le Bouquet complet : {money(priceOf(prices, 'full'))} par semaine{save > 0 ? `, soit ${money(save)} d'économie` : ''}.</p>
      </div>
      <div className="lk-devices" aria-hidden>
        <div className="lk-dev laptop"><div className="lk-bezel"><Screen imgs={imgs} start={0} /></div><div className="lk-base" /></div>
        <div className="lk-dev tablet"><div className="lk-bezel"><Screen imgs={imgs} start={3} /></div></div>
        <div className="lk-dev phone"><div className="lk-bezel"><span className="lk-notch" /><Screen imgs={imgs} start={6} phone /></div></div>
      </div>
    </section>
  )
}

/* Bandeau Life Magazine pour les non abonnes */
export function MagPromo({ prices, onSubscribe }) {
  return (
    <section className="lk-mag">
      <span className="lk-mag-glow" />
      <img className="lk-mag-logo" src="/brand/li-magazine.png" alt="Life Magazine" draggable={false} />
      <div className="lk-mag-txt">
        <span className="lk-kicker"><Sparkle size={14} weight="fill" /> Life Magazine</span>
        <h2>Débloque tout le kiosque</h2>
        <p>Life People, Life Auto, Life Tech, Life Style et Life Gaming : tous les numéros en illimité, dès leur sortie.</p>
      </div>
      <div className="lk-mag-act">
        <div className="lk-price"><strong>{money(priceOf(prices, 'mag'))}</strong><span>par semaine</span></div>
        <button className="lk-cta" onClick={onSubscribe}>Je m'abonne <ArrowRight size={18} weight="bold" /></button>
      </div>
    </section>
  )
}
