// Effets JavaScript des cartes : lumiere sous la souris, inclinaison 3D, apparition en cascade.
// Pas de state React : on ecrit directement des variables CSS, une fois par frame.
const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function initFx() {
  let frame = 0
  let last = null

  document.addEventListener('pointermove', (e) => {
    last = e
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      const el = last.target.closest?.('.spot')
      if (!el) return
      const r = el.getBoundingClientRect()
      const x = last.clientX - r.left
      const y = last.clientY - r.top
      el.style.setProperty('--mx', `${x}px`)
      el.style.setProperty('--my', `${y}px`)
      if (el.classList.contains('tilt') && !reduce()) {
        const rx = ((y / r.height) - 0.5) * -7
        const ry = ((x / r.width) - 0.5) * 9
        el.style.transform = `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg) translateY(-4px)`
      }
    })
  }, { passive: true })

  document.addEventListener('pointerout', (e) => {
    const el = e.target.closest?.('.tilt')
    if (el && !el.contains(e.relatedTarget)) el.style.transform = ''
  })

  // Apparition en cascade des cartes quand elles entrent a l'ecran
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return
      en.target.classList.add('in')
      io.unobserve(en.target)
    })
  }, { threshold: 0.12 })

  const scan = (root) => {
    root.querySelectorAll?.('.reveal:not(.in)').forEach((el) => {
      if (reduce()) el.classList.add('in')
      else io.observe(el)
    })
  }
  scan(document)
  new MutationObserver((muts) => muts.forEach((m) => m.addedNodes.forEach((n) => n.nodeType === 1 && scan(n.parentNode || n))))
    .observe(document.body, { childList: true, subtree: true })
}
