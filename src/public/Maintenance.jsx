import { Wrench } from '@phosphor-icons/react'

// Page affichee a la place de la tablette publique pendant la maintenance
export default function Maintenance() {
  return (
    <div className="mt-page">
      <style>{`
        .mt-page { position: fixed; inset: 0; display: grid; place-items: center; overflow: hidden;
          background: radial-gradient(900px 600px at 50% 40%, rgba(200, 16, 46, .22), transparent 70%), #0a0a0c;
          color: #f4f4f6; font-family: Ubuntu, system-ui, sans-serif; text-align: center; padding: 24px; }
        .mt-page::before { content: ''; position: absolute; inset: -40%; pointer-events: none;
          background: conic-gradient(from 0deg, transparent, rgba(255, 40, 70, .10), transparent 30%);
          animation: mt-spin 14s linear infinite; }
        .mt-card { position: relative; max-width: 720px; display: grid; justify-items: center; gap: 22px; }
        .mt-logo { width: min(340px, 70vw); filter: drop-shadow(0 0 28px rgba(255, 30, 60, .45)); }
        .mt-ico { width: 104px; height: 104px; border-radius: 50%; display: grid; place-items: center;
          background: linear-gradient(160deg, #ff3b55, #a30d24); box-shadow: 0 0 0 10px rgba(255, 40, 70, .12), 0 0 60px rgba(255, 40, 70, .55);
          animation: mt-pulse 2.4s ease-in-out infinite; }
        .mt-title { margin: 0; font-size: clamp(42px, 8vw, 88px); font-weight: 700; letter-spacing: -.02em; line-height: 1.05;
          background: linear-gradient(180deg, #fff, #ffb3be); -webkit-background-clip: text; background-clip: text; color: transparent; }
        .mt-text { margin: 0; font-size: clamp(17px, 2.2vw, 22px); color: #c9c9d1; line-height: 1.5; }
        .mt-bar { width: min(420px, 80vw); height: 6px; border-radius: 99px; background: rgba(255, 255, 255, .08); overflow: hidden; }
        .mt-bar span { display: block; width: 40%; height: 100%; border-radius: inherit;
          background: linear-gradient(90deg, transparent, #ff2d4a, transparent); animation: mt-load 1.8s ease-in-out infinite; }
        @keyframes mt-spin { to { transform: rotate(360deg) } }
        @keyframes mt-pulse { 50% { transform: scale(1.06); box-shadow: 0 0 0 16px rgba(255, 40, 70, .08), 0 0 80px rgba(255, 40, 70, .7) } }
        @keyframes mt-load { from { transform: translateX(-100%) } to { transform: translateX(250%) } }
        @media (prefers-reduced-motion: reduce) { .mt-page::before, .mt-ico, .mt-bar span { animation: none } }
      `}</style>
      <div className="mt-card">
        <img className="mt-logo" src="/brand/li-logo.png" alt="Lifeinvader" />
        <div className="mt-ico"><Wrench size={52} weight="fill" color="#fff" /></div>
        <h1 className="mt-title">Maintenance en cours</h1>
        <p className="mt-text">La tablette Lifeinvader est temporairement indisponible.<br />Revenez un peu plus tard, New Santos.</p>
        <div className="mt-bar"><span /></div>
      </div>
    </div>
  )
}
