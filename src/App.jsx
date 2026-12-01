import { useEffect, useRef, useState, useCallback } from 'react'
import { db, isConfigured, doc, setDoc, onSnapshot } from './firebase'

const APP_VERSION = 'v47 · Noel 2026 · 3D + Pere Noel'
const DOC_ID = 'state'
const LS_KEY = 'advent_2026_v1'
const DAYS = 26   // jusqu'au 26 déc. pour inclure les 4 samedis spéciaux
const TOTAL_PRIZE = 1500

// Les 4 samedis de décembre 2026 : 5, 12, 19, 26 → journées "Meilleur Vendeur".
const SATURDAYS = [5, 12, 19, 26]

const SURPRISES = [
  '🎁', '⭐', '🍬', '🔔', '🧦', '🍫', '🎀', '🕯️', '❄️', '🦌', '🍪', '🎄',
  '🧸', '🥛', '🎶', '🛷', '🧤', '🍊', '🌟', '🎅', '⛄', '🎊', '🔮', '🏆',
  '💝', '👑',
]

const rid = () => Math.random().toString(36).slice(2)

export default function App() {
  const [opened, setOpened] = useState(() => {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}').opened || [] } catch { return [] }
  })
  const [resetKey, setResetKey] = useState(() => {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}').resetKey || 'init' } catch { return 'init' }
  })
  const [online, setOnline] = useState(false)
  const [syncErr, setSyncErr] = useState(false)
  const [errCode, setErrCode] = useState('')
  const [burst, setBurst] = useState(null)
  const [peek, setPeek] = useState(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [santaRun, setSantaRun] = useState(0)     // relance l'animation du traîneau

  const openedRef = useRef(opened)
  const resetKeyRef = useRef(resetKey)
  useEffect(() => { openedRef.current = opened }, [opened])
  useEffect(() => { resetKeyRef.current = resetKey }, [resetKey])

  const persistLocal = useCallback((o, rk) => {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ opened: o, resetKey: rk })) } catch { /* ignore */ }
  }, [])

  // ---------- Synchro ----------
  const writeTimer = useRef(null)
  const retryTimer = useRef(null)
  const retryDelay = useRef(1000)
  const writeNow = useCallback(() => {
    if (!isConfigured || !db) return
    setDoc(doc(db, 'challenge', DOC_ID), {
      adventOpened: openedRef.current,
      adventResetKey: resetKeyRef.current || 'init',
      adventUpdatedAt: Date.now(),
    }, { merge: true })
      .then(() => {
        setSyncErr(false); setErrCode(''); retryDelay.current = 1000
        if (retryTimer.current) { clearTimeout(retryTimer.current); retryTimer.current = null }
      })
      .catch(e => {
        setSyncErr(true); setErrCode(e?.code || e?.message || 'inconnue')
        if (retryTimer.current) clearTimeout(retryTimer.current)
        retryTimer.current = setTimeout(() => {
          retryDelay.current = Math.min(retryDelay.current * 2, 30000); writeNow()
        }, retryDelay.current)
      })
  }, [])
  const scheduleWrite = useCallback(() => {
    if (writeTimer.current) clearTimeout(writeTimer.current)
    writeTimer.current = setTimeout(writeNow, 250)
  }, [writeNow])

  useEffect(() => {
    if (!isConfigured || !db) return
    const unsub = onSnapshot(doc(db, 'challenge', DOC_ID), snap => {
      setOnline(true)
      const d = snap.exists() ? snap.data() : null
      if (!d) return
      const srvOpened = Array.isArray(d.adventOpened) ? d.adventOpened : []
      const srvRK = d.adventResetKey || 'init'
      if (srvRK !== resetKeyRef.current) {
        setResetKey(srvRK); setOpened(srvOpened); persistLocal(srvOpened, srvRK); return
      }
      const union = [...new Set([...openedRef.current, ...srvOpened])]
      if (union.length !== openedRef.current.length) { setOpened(union); persistLocal(union, srvRK) }
      if (union.length !== srvOpened.length) scheduleWrite()
    }, () => { setOnline(false); setSyncErr(true) })
    return () => { unsub(); if (writeTimer.current) clearTimeout(writeTimer.current) }
  }, [persistLocal, scheduleWrite])

  useEffect(() => {
    const flush = () => { if (writeTimer.current) { clearTimeout(writeTimer.current); writeTimer.current = null; writeNow() } }
    const onVis = () => { if (document.hidden) flush() }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', flush)
    return () => { document.removeEventListener('visibilitychange', onVis); window.removeEventListener('pagehide', flush) }
  }, [writeNow])

  // Le père Noël repasse tout seul régulièrement
  useEffect(() => {
    const t = setInterval(() => setSantaRun(n => n + 1), 26000)
    return () => clearInterval(t)
  }, [])

  const openDoor = useCallback((n) => {
    if (openedRef.current.includes(n)) { setPeek(n); return }
    const next = [...openedRef.current, n]
    openedRef.current = next
    setOpened(next); persistLocal(next, resetKeyRef.current)
    setBurst(n); setTimeout(() => setBurst(b => (b === n ? null : b)), 1800)
    setTimeout(() => setPeek(n), 900)
    if (SATURDAYS.includes(n)) setSantaRun(x => x + 1)   // samedi spécial → le traîneau passe
    if (navigator.vibrate) { try { navigator.vibrate([15, 40, 25]) } catch { /* ignore */ } }
    scheduleWrite()
  }, [persistLocal, scheduleWrite])

  const doReset = useCallback(() => {
    const rk = rid()
    setResetKey(rk); setOpened([]); openedRef.current = []; resetKeyRef.current = rk
    persistLocal([], rk); setConfirmReset(false); setPeek(null)
    if (isConfigured && db) {
      setDoc(doc(db, 'challenge', DOC_ID), { adventOpened: [], adventResetKey: rk, adventUpdatedAt: Date.now() }, { merge: true })
        .catch(() => setSyncErr(true))
    }
  }, [persistLocal])

  const today = new Date()
  const todayNum = today.getMonth() === 11 ? today.getDate() : 0
  const count = opened.length
  const isSaturday = peek && SATURDAYS.includes(peek)

  return (
    <div className="xm">
      {/* ---------- DÉCOR ---------- */}
      <div className="xm-sky" aria-hidden="true">
        <div className="xm-aurora" />
        <div className="xm-moon" />
        {Array.from({ length: 40 }, (_, i) => (
          <span key={i} className="xm-flake"
            style={{ left: `${(i * 2.5) % 100}%`, fontSize: `${7 + (i % 5) * 4}px`,
              animationDelay: `${(i % 10) * 1.2}s`, animationDuration: `${9 + (i % 6) * 2.5}s`,
              opacity: 0.3 + (i % 4) * 0.17 }}>
            {i % 3 === 0 ? '❅' : i % 3 === 1 ? '❆' : '•'}
          </span>
        ))}
        {/* montagnes + sapins */}
        <div className="xm-hills" />
        <div className="xm-trees">
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i} className="xm-tree" style={{ left: `${4 + i * 11.5}%`, transform: `scale(${0.6 + (i % 3) * 0.25})` }} />
          ))}
        </div>
      </div>

      {/* ---------- PÈRE NOËL + TRAÎNEAU + RENNES ---------- */}
      <div className="xm-santa-lane" aria-hidden="true">
        <div className="xm-santa" key={santaRun}>
          <div className="xm-reindeer xm-r3"><Reindeer /></div>
          <div className="xm-reindeer xm-r2"><Reindeer /></div>
          <div className="xm-reindeer xm-r1"><Reindeer nose /></div>
          <div className="xm-rope" />
          <div className="xm-sleigh">
            <div className="xm-sleigh-body">
              <span className="xm-sleigh-gift xm-g1">🎁</span>
              <span className="xm-sleigh-gift xm-g2">🎁</span>
              <span className="xm-sleigh-gift xm-g3">🎀</span>
            </div>
            <div className="xm-sleigh-curl" />
            <div className="xm-santa-fig">
              <span className="xm-santa-hat" />
              <span className="xm-santa-face" />
              <span className="xm-santa-beard" />
              <span className="xm-santa-arm" />
            </div>
          </div>
          <span className="xm-sparkles">
            {Array.from({ length: 7 }, (_, i) => <i key={i} style={{ '--i': i }} />)}
          </span>
        </div>
      </div>

      {/* ---------- EN-TÊTE ---------- */}
      <header className="xm-header">
        <div className="xm-ribbon">🎄 Noël 2026 🎄</div>
        <h1 className="xm-title">Calendrier de l'Avent</h1>

        <div className="xm-prize">
          <span className="xm-prize-ico">🎟️</span>
          <span className="xm-prize-txt">
            Jusqu'à <b className="xm-prize-num">{TOTAL_PRIZE}€</b> de chèques cadeaux à récupérer
          </span>
          <span className="xm-prize-shine" />
        </div>

        <div className="xm-sat">
          ⭐ 4 samedis spéciaux <b>Meilleur Vendeur</b> ·
          {SATURDAYS.map((d, i) => (
            <span key={d} className={`xm-sat-pill ${d === todayNum ? 'xm-sat-live' : ''}`}>
              {d}{i < SATURDAYS.length - 1 ? '' : ''} déc.
            </span>
          ))}
        </div>

        <div className="xm-counter">
          <span className="xm-counter-num">{count}</span>
          <span className="xm-counter-lbl">case{count > 1 ? 's' : ''} ouverte{count > 1 ? 's' : ''} sur {DAYS}</span>
        </div>
      </header>

      {/* ---------- CALENDRIER 3D ---------- */}
      <main className="xm-main">
        <div className="xm-calendar">
          <div className="xm-cal-glow" aria-hidden="true" />
          {Array.from({ length: DAYS }, (_, i) => {
            const n = i + 1
            const isOpen = opened.includes(n)
            const isToday = n === todayNum
            const isSat = SATURDAYS.includes(n)
            return (
              <button key={n}
                className={`xm-door ${isOpen ? 'xm-door-open' : ''} ${isToday ? 'xm-door-today' : ''} ${isSat ? 'xm-door-sat' : ''} ${burst === n ? 'xm-door-burst' : ''}`}
                onClick={() => openDoor(n)}
                aria-label={`Case ${n}${isSat ? ' — samedi spécial' : ''}${isOpen ? ' (ouverte)' : ''}`}>
                <span className="xm-door-scene">
                  {/* fond de la niche */}
                  <span className="xm-door-inner">
                    <span className="xm-door-glow" />
                    {/* le cadeau qui JAILLIT en 3D */}
                    <span className="xm-gift3d">
                      <span className="xm-gift-lid" />
                      <span className="xm-gift-box">
                        <span className="xm-gift-ribbon-v" />
                        <span className="xm-gift-ribbon-h" />
                      </span>
                      <span className="xm-gift-emoji">{SURPRISES[i]}</span>
                      <span className="xm-gift-rays" />
                    </span>
                  </span>
                  {/* le battant 3D */}
                  <span className="xm-door-panel">
                    <span className="xm-door-face">
                      <span className="xm-door-num">{n}</span>
                      {isSat && <span className="xm-door-sat-badge">⭐</span>}
                      {isToday && <span className="xm-door-star">★</span>}
                      <span className="xm-door-shine" />
                    </span>
                    <span className="xm-door-edge" />
                  </span>
                </span>
                {burst === n && (
                  <span className="xm-confetti" aria-hidden="true">
                    {Array.from({ length: 14 }, (_, k) => (
                      <i key={k} style={{ '--a': `${k * 25.7}deg`, '--d': `${0.25 + (k % 5) * 0.09}s` }} />
                    ))}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </main>

      <footer className="xm-footer">
        <button className="xm-reset" onClick={() => setConfirmReset(true)}>↺ Tout refermer</button>
        <button className="xm-santa-btn" onClick={() => setSantaRun(n => n + 1)}>🛷 Père Noël</button>
        <span className="xm-status">
          {!isConfigured ? '📴 Local' : syncErr ? `⚠️ ${errCode}` : online ? '🟢 Partagé en direct' : '🟡 Connexion…'}
        </span>
        <span className="xm-version">{APP_VERSION}</span>
      </footer>

      {/* ---------- CARTE SURPRISE ---------- */}
      {peek && (
        <div className="xm-modal" onClick={() => setPeek(null)}>
          <div className={`xm-card ${isSaturday ? 'xm-card-sat' : ''}`} onClick={e => e.stopPropagation()}>
            <div className="xm-card-rays" aria-hidden="true" />
            {isSaturday && <div className="xm-card-crown">👑</div>}
            <div className="xm-card-day">{isSaturday ? 'Samedi spécial' : 'Case'} {peek}</div>
            <div className="xm-card-gift">{SURPRISES[peek - 1]}</div>
            {isSaturday ? (
              <div className="xm-card-txt"><b>MEILLEUR VENDEUR</b><br />Journée spéciale — à toi de jouer&nbsp;! ⭐</div>
            ) : (
              <div className="xm-card-txt">Joyeux Noël&nbsp;! 🎄</div>
            )}
            <button className="xm-card-btn" onClick={() => setPeek(null)}>Fermer</button>
          </div>
        </div>
      )}

      {confirmReset && (
        <div className="xm-modal" onClick={() => setConfirmReset(false)}>
          <div className="xm-card" onClick={e => e.stopPropagation()}>
            <div className="xm-card-gift">🧹</div>
            <div className="xm-card-day">Tout refermer&nbsp;?</div>
            <div className="xm-card-txt">Les 24 cases seront refermées pour tout le monde.</div>
            <div className="xm-card-actions">
              <button className="xm-card-btn xm-ghost" onClick={() => setConfirmReset(false)}>Annuler</button>
              <button className="xm-card-btn" onClick={doReset}>Oui, refermer</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/* Un renne en pur CSS, pattes animées */
function Reindeer({ nose }) {
  return (
    <span className="xm-deer">
      <span className="xm-deer-antler xm-deer-antler-l" />
      <span className="xm-deer-antler xm-deer-antler-r" />
      <span className="xm-deer-head">
        <span className={`xm-deer-nose ${nose ? 'xm-deer-nose-red' : ''}`} />
      </span>
      <span className="xm-deer-body" />
      <span className="xm-deer-tail" />
      <span className="xm-deer-leg xm-deer-leg-1" />
      <span className="xm-deer-leg xm-deer-leg-2" />
      <span className="xm-deer-leg xm-deer-leg-3" />
      <span className="xm-deer-leg xm-deer-leg-4" />
    </span>
  )
}
