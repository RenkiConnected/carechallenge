import { useEffect, useMemo, useState } from 'react'
import './noel.css'

/* =====================================================================
   🎄 Surprise du 25 décembre : cadeau qui s'ouvre → enveloppe → virement de 100 €
   Animation 100 % CSS (aucun minuteur JS) : fluide sur smartphone et filmable image par image.
   ===================================================================== */

const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }

export default function NoelSurprise({ onClose }) {
  const [canClose, setCanClose] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setCanClose(true), 9600)
    const k = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    document.body.classList.add('xm-noscroll')
    return () => { clearTimeout(t); window.removeEventListener('keydown', k); document.body.classList.remove('xm-noscroll') }
  }, [onClose])

  const snow = useMemo(() => Array.from({ length: 46 }, (_, i) => ({
    left: `${rnd(i, 1) * 100}%`, s: `${3 + rnd(i, 2) * 6}px`, dur: `${7 + rnd(i, 3) * 7}s`,
    delay: `${-rnd(i, 4) * 14}s`, drift: `${(rnd(i, 5) - 0.5) * 80}px`, o: 0.45 + rnd(i, 6) * 0.55,
  })), [])
  const stars = useMemo(() => Array.from({ length: 34 }, (_, i) => ({
    left: `${rnd(i, 7) * 100}%`, top: `${rnd(i, 8) * 62}%`, s: `${1.5 + rnd(i, 9) * 2.5}px`,
    dur: `${1.6 + rnd(i, 10) * 2.4}s`, delay: `${-rnd(i, 11) * 4}s`,
  })), [])
  const confetti = useMemo(() => {
    const C = ['#ffd24a', '#ff5d72', '#7cf0b0', '#ffffff', '#6cc8ff', '#ffb347']
    return Array.from({ length: 56 }, (_, i) => {
      const a = (-90 + (rnd(i, 12) - 0.5) * 150) * Math.PI / 180
      const d = 120 + rnd(i, 13) * 230
      return {
        x: `${Math.cos(a) * d}px`, y: `${Math.sin(a) * d}px`, fall: `${160 + rnd(i, 14) * 260}px`,
        r: `${(rnd(i, 15) - 0.5) * 1080}deg`, w: `${6 + rnd(i, 16) * 7}px`, h: `${8 + rnd(i, 17) * 10}px`,
        c: C[i % C.length], br: i % 4 === 0 ? '50%' : '2px', delay: `${2.3 + rnd(i, 18) * 0.25}s`,
      }
    })
  }, [])
  const glitter = useMemo(() => Array.from({ length: 18 }, (_, i) => ({
    left: `${8 + rnd(i, 19) * 84}%`, top: `${rnd(i, 20) * 100}%`, delay: `${7.2 + rnd(i, 21) * 2.6}s`, s: `${8 + rnd(i, 22) * 10}px`,
  })), [])

  return (
    <div className="nv" role="dialog" aria-label="Joyeux Noël 2026">
      <div className="nv-sky" />
      <div className="nv-moon" />
      {stars.map((s, i) => <i key={i} className="nv-star" style={{ left: s.left, top: s.top, width: s.s, height: s.s, animationDuration: s.dur, animationDelay: s.delay }} />)}
      <div className="nv-hills"><span /><span /></div>
      {snow.map((f, i) => (
        <i key={i} className="nv-flake" style={{ left: f.left, width: f.s, height: f.s, opacity: f.o, animationDuration: f.dur, animationDelay: f.delay, '--drift': f.drift }} />
      ))}

      <div className="nv-msg">
        <p className="nv-l1">Renki Connected, David et Yannis</p>
        <p className="nv-l2">vous souhaitent un</p>
        <h1 className="nv-l3">Joyeux Noël <span>2026</span></h1>
        <p className="nv-l4">et de bonnes fêtes 🎄</p>
      </div>

      <div className="nv-stage">
        <div className="nv-rays" />
        <div className="nv-halo" />

        {/* ---------- Enveloppe + virement ---------- */}
        <div className="nv-envwrap">
          <div className="nv-env">
            <div className="nv-back" />
            <div className="nv-card">
              <div className="nv-card-in">
                <span className="nv-card-tag">🎁 Virement</span>
                <span className="nv-amt"><span className="nv-num" /> €</span>
                <span className="nv-card-sub">Cadeau de Noël</span>
                <span className="nv-card-from">De la part de Renki Connected, David et Yannis</span>
              </div>
            </div>
            <div className="nv-pocket" />
            <div className="nv-flap" />
            <span className="nv-seal">RC</span>
          </div>
        </div>

        {/* ---------- Le cadeau ---------- */}
        <div className="nv-gift">
          <div className="nv-giftin">
            <div className="nv-box"><span className="nv-rib-v" /></div>
            <div className="nv-lid">
              <span className="nv-rib-v" />
              <span className="nv-bow nv-bow-l" /><span className="nv-bow nv-bow-r" /><span className="nv-knot" />
            </div>
          </div>
        </div>

        <div className="nv-confetti">
          {confetti.map((c, i) => (
            <i key={i} style={{ '--x': c.x, '--y': c.y, '--fall': c.fall, '--r': c.r, width: c.w, height: c.h, background: c.c, borderRadius: c.br, animationDelay: c.delay }} />
          ))}
        </div>
        <div className="nv-glitter">
          {glitter.map((g, i) => <i key={i} style={{ left: g.left, top: g.top, width: g.s, height: g.s, animationDelay: g.delay }} />)}
        </div>
      </div>

      <div className="nv-foot">
        <button className="nv-close" onClick={onClose} disabled={!canClose}>Merci ! ❤️</button>
      </div>
    </div>
  )
}
