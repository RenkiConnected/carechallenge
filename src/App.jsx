import { useEffect, useRef, useState, useCallback } from 'react'
import { db, isConfigured, doc, setDoc, onSnapshot } from './firebase'

const APP_VERSION = 'v46 · Noel 2026 · Calendrier de l Avent'
const DOC_ID = 'state'                 // chemin déjà autorisé par les règles Firebase
const LS_KEY = 'advent_2026_v1'
const DAYS = 24

// Petits messages derrière chaque case (décoratif pour l'instant — aucune règle de jeu).
const SURPRISES = [
  '🎁', '⭐', '🍬', '🔔', '🧦', '🍫', '🎀', '🕯️', '❄️', '🦌', '🍪', '🎄',
  '🧸', '🥛', '🎶', '🛷', '🧤', '🍊', '🌟', '🎅', '⛄', '🎊', '🔮', '🏆',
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
  const [burst, setBurst] = useState(null)    // case qui vient d'être ouverte (confettis)
  const [peek, setPeek] = useState(null)      // grande carte de la surprise
  const [confirmReset, setConfirmReset] = useState(false)

  const openedRef = useRef(opened)
  const resetKeyRef = useRef(resetKey)
  useEffect(() => { openedRef.current = opened }, [opened])
  useEffect(() => { resetKeyRef.current = resetKey }, [resetKey])

  const persistLocal = useCallback((o, rk) => {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ opened: o, resetKey: rk })) } catch { /* ignore */ }
  }, [])

  // --- Synchro (mêmes principes que la version qui fonctionnait) ---
  const writeTimer = useRef(null)
  const retryTimer = useRef(null)
  const retryDelay = useRef(1000)
  const writeNow = useCallback(() => {
    if (!isConfigured || !db) return
    const ref = doc(db, 'challenge', DOC_ID)
    setDoc(ref, {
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
    const ref = doc(db, 'challenge', DOC_ID)
    const unsub = onSnapshot(ref, snap => {
      setOnline(true)
      const d = snap.exists() ? snap.data() : null
      if (!d) return
      const srvOpened = Array.isArray(d.adventOpened) ? d.adventOpened : []
      const srvRK = d.adventResetKey || 'init'
      if (srvRK !== resetKeyRef.current) {
        setResetKey(srvRK); setOpened(srvOpened); persistLocal(srvOpened, srvRK)
        return
      }
      // Union : une case ouverte quelque part reste ouverte partout.
      const union = [...new Set([...openedRef.current, ...srvOpened])]
      if (union.length !== openedRef.current.length) { setOpened(union); persistLocal(union, srvRK) }
      if (union.length !== srvOpened.length) scheduleWrite()
    }, () => { setOnline(false); setSyncErr(true) })
    return () => { unsub(); if (writeTimer.current) clearTimeout(writeTimer.current) }
  }, [persistLocal, scheduleWrite])

  // Sauvegarde forcée si on quitte / met en arrière-plan
  useEffect(() => {
    const flush = () => { if (writeTimer.current) { clearTimeout(writeTimer.current); writeTimer.current = null; writeNow() } }
    const onVis = () => { if (document.hidden) flush() }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', flush)
    return () => { document.removeEventListener('visibilitychange', onVis); window.removeEventListener('pagehide', flush) }
  }, [writeNow])

  const openDoor = useCallback((n) => {
    if (openedRef.current.includes(n)) { setPeek(n); return }
    const next = [...openedRef.current, n]
    openedRef.current = next
    setOpened(next); persistLocal(next, resetKeyRef.current)
    setBurst(n); setTimeout(() => setBurst(b => (b === n ? null : b)), 1400)
    setTimeout(() => setPeek(n), 520)
    if (navigator.vibrate) { try { navigator.vibrate(18) } catch { /* ignore */ } }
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
  const isDecember = today.getMonth() === 11
  const todayNum = isDecember ? today.getDate() : 0
  const count = opened.length

  return (
    <div className="xm">
      {/* Neige + décor de fond */}
      <div className="xm-sky" aria-hidden="true">
        {Array.from({ length: 36 }, (_, i) => (
          <span key={i} className="xm-flake"
            style={{ left: `${(i * 2.78) % 100}%`, fontSize: `${8 + (i % 5) * 4}px`,
              animationDelay: `${(i % 9) * 1.3}s`, animationDuration: `${8 + (i % 6) * 2.5}s`,
              opacity: 0.35 + (i % 4) * 0.15 }}>
            {i % 3 === 0 ? '❅' : i % 3 === 1 ? '❆' : '•'}
          </span>
        ))}
      </div>

      <header className="xm-header">
        <div className="xm-ribbon">🎄 Noël 2026 🎄</div>
        <h1 className="xm-title">Calendrier de l'Avent</h1>
        <p className="xm-sub">Ouvre une case chaque jour… ⛄</p>
        <div className="xm-counter">
          <span className="xm-counter-num">{count}</span>
          <span className="xm-counter-lbl">case{count > 1 ? 's' : ''} ouverte{count > 1 ? 's' : ''} sur {DAYS}</span>
        </div>
      </header>

      {/* Les bonhommes de neige animés */}
      <div className="xm-snowmen" aria-hidden="true">
        {[0, 1, 2].map(i => (
          <div key={i} className={`xm-snowman xm-snowman-${i}`}>
            <div className="xm-sm-hat" />
            <div className="xm-sm-head">
              <span className="xm-sm-eye xm-sm-eye-l" />
              <span className="xm-sm-eye xm-sm-eye-r" />
              <span className="xm-sm-nose" />
            </div>
            <div className="xm-sm-scarf" />
            <div className="xm-sm-body">
              <span className="xm-sm-btn" /><span className="xm-sm-btn" /><span className="xm-sm-btn" />
            </div>
            <div className="xm-sm-arm xm-sm-arm-l" />
            <div className="xm-sm-arm xm-sm-arm-r" />
            <div className="xm-sm-base" />
          </div>
        ))}
      </div>

      {/* LE CALENDRIER */}
      <main className="xm-main">
        <div className="xm-calendar">
          {Array.from({ length: DAYS }, (_, i) => {
            const n = i + 1
            const isOpen = opened.includes(n)
            const isToday = n === todayNum
            return (
              <button key={n}
                className={`xm-door ${isOpen ? 'xm-door-open' : ''} ${isToday ? 'xm-door-today' : ''} ${burst === n ? 'xm-door-burst' : ''}`}
                onClick={() => openDoor(n)}
                aria-label={`Case ${n}${isOpen ? ' (ouverte)' : ''}`}>
                {/* contenu révélé derrière le battant */}
                <span className="xm-door-inner">
                  <span className="xm-door-gift">{SURPRISES[i]}</span>
                </span>
                {/* le battant qui pivote */}
                <span className="xm-door-panel">
                  <span className="xm-door-num">{n}</span>
                  {isToday && <span className="xm-door-star">★</span>}
                </span>
                {burst === n && (
                  <span className="xm-confetti" aria-hidden="true">
                    {Array.from({ length: 10 }, (_, k) => (
                      <i key={k} style={{ '--a': `${k * 36}deg`, '--d': `${0.3 + (k % 4) * 0.12}s` }} />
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
        <span className="xm-status">
          {!isConfigured ? '📴 Local' : syncErr ? `⚠️ ${errCode}` : online ? '🟢 Partagé en direct' : '🟡 Connexion…'}
        </span>
        <span className="xm-version">{APP_VERSION}</span>
      </footer>

      {/* Grande carte de la surprise */}
      {peek && (
        <div className="xm-modal" onClick={() => setPeek(null)}>
          <div className="xm-card" onClick={e => e.stopPropagation()}>
            <div className="xm-card-day">Case {peek}</div>
            <div className="xm-card-gift">{SURPRISES[peek - 1]}</div>
            <div className="xm-card-txt">Joyeux Noël&nbsp;! 🎄</div>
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
