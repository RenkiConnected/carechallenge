import { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import { db, isConfigured, doc, setDoc, onSnapshot } from './firebase'

const APP_VERSION = 'v50 · Noel 2026 · bonshommes de neige'
const DOC_ID = 'state'
const LS_KEY = 'advent_2026_v1'
const LS_IGNORED = 'advent_2026_ignored' // cases refermées sur CE navigateur uniquement
const YEAR = 2026
const MONTH = 11 // décembre
const DAYS = 31
const TOTAL_PRIZE = 1500

const WEEK = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
const DAY_LONG = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const dateOf = n => new Date(YEAR, MONTH, n)
const FIRST_OFFSET = (dateOf(1).getDay() + 6) % 7          // 1er déc. 2026 = mardi → 1 case vide
const TRAILING = (7 - ((FIRST_OFFSET + DAYS) % 7)) % 7
const SATURDAYS = Array.from({ length: DAYS }, (_, i) => i + 1).filter(n => dateOf(n).getDay() === 6)
const SPECIAL = { 24: 'Réveillon de Noël', 25: 'Joyeux Noël', 31: 'Réveillon du Nouvel An' }

// ---- Case du 25 décembre : verrouillée jusqu'au jour J, puis s'ouvre TOUTE SEULE.
// Contenu provisoire : à remplacer quand Renki aura donné la surprise.
const XMAS_DAY = 25
const XMAS_SURPRISE = { emoji: '🎁', title: 'Joyeux Noël', msg: 'La grande surprise de Noël sera dévoilée ici 🎅' }
const isXmasUnlocked = () => {
  const t = new Date()
  return t.getFullYear() > YEAR || (t.getFullYear() === YEAR && t.getMonth() === MONTH && t.getDate() >= XMAS_DAY)
}

// ---- Collaborateurs affichés sur les bonshommes de neige (tirés au hasard à chaque visite)
const TEAM = ['Yannis', 'David', 'Florent', 'Quentin', 'Bryan', 'Damien', 'Anthony', 'Romain', 'Yasmine',
  'Michael', 'Leo', 'Natasha', 'Jeff', 'Cindy', 'Johan', 'Adrien', 'Gillou']
const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }
const SM_COLORS = [
  { hat: '#e03049', scarf: '#e03049' }, { hat: '#1f8a55', scarf: '#2fbf71' }, { hat: '#3b6fd8', scarf: '#4fb3ff' },
  { hat: '#7c4dff', scarf: '#a786ff' }, { hat: '#d99c10', scarf: '#ffd24a' }, { hat: '#e0569b', scarf: '#ff7ab6' },
]

const SURPRISES = [
  '🎁', '⭐', '🍬', '🔔', '🧦', '🍫', '🎀', '🕯️', '❄️', '🦌', '🍪', '🎄', '🧸', '🥛', '🎶', '🛷',
  '🧤', '🍊', '🌟', '🎅', '⛄', '🎊', '🔮', '🎄', '🎅', '🏆', '💝', '🍭', '🎉', '✨', '🥂',
]
const emojiOf = n => (n === XMAS_DAY ? XMAS_SURPRISE.emoji : SATURDAYS.includes(n) ? '👑' : SURPRISES[n - 1])
const themeOf = n => (SATURDAYS.includes(n) ? 'sat' : SPECIAL[n] ? 'gold' : n % 2 ? 'red' : 'green')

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
  const [unbox, setUnbox] = useState(null)       // grande scène 3D d'ouverture
  const [confirmReset, setConfirmReset] = useState(false)
  const [santaRun, setSantaRun] = useState(0)
  const [drops, setDrops] = useState([])         // cadeaux lâchés par le traîneau
  const sleighRef = useRef(null)
  const [toast, setToast] = useState('')
  const [shake, setShake] = useState(null)
  const names = useMemo(() => shuffle(TEAM), [])
  const xmasUnlocked = isXmasUnlocked()

  const openedRef = useRef(opened)
  const resetKeyRef = useRef(resetKey)
  useEffect(() => { openedRef.current = opened }, [opened])
  useEffect(() => { resetKeyRef.current = resetKey }, [resetKey])

  // « Tout refermer » ne touche QUE ce navigateur : on mémorise localement les cases à ignorer
  // (celles ouvertes au moment du reset), sans rien effacer sur le serveur pour les autres.
  const ignoredRef = useRef(new Set((() => { try { return JSON.parse(localStorage.getItem(LS_IGNORED) || '[]') } catch { return [] } })()))
  const saveIgnored = () => { try { localStorage.setItem(LS_IGNORED, JSON.stringify([...ignoredRef.current])) } catch { /* ignore */ } }
  const serverOpenedRef = useRef([])

  const persistLocal = useCallback((o, rk) => {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ opened: o, resetKey: rk })) } catch { /* ignore */ }
  }, [])

  // ---------- Synchro Firebase ----------
  const writeTimer = useRef(null)
  const retryTimer = useRef(null)
  const retryDelay = useRef(1000)
  const writeNow = useCallback(() => {
    if (!isConfigured || !db) return
    setDoc(doc(db, 'challenge', DOC_ID), {
      adventOpened: [...new Set([...serverOpenedRef.current, ...openedRef.current])],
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
      serverOpenedRef.current = srvOpened
      const visible = srvOpened.filter(n => !ignoredRef.current.has(n))
      const union = [...new Set([...openedRef.current, ...visible])]
      if (union.length !== openedRef.current.length) { openedRef.current = union; setOpened(union); persistLocal(union, srvRK) }
      if (openedRef.current.some(n => !srvOpened.includes(n))) scheduleWrite()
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

  // ---------- Le traîneau lâche des cadeaux pendant qu'il vole ----------
  useEffect(() => {
    const COLORS = ['#ff4d64', '#2fbf71', '#ffd24a', '#6cc8ff', '#a786ff']
    const t = setInterval(() => {
      if (document.hidden) return
      const el = sleighRef.current
      if (!el) return
      const r = el.getBoundingClientRect()
      if (!r.width || r.right < 20 || r.left > window.innerWidth - 20) return
      const id = rid()
      const y = r.top + r.height * 0.55
      const dur = 2 + Math.random() * 1.3
      const drop = {
        id, x: r.left + r.width * (0.25 + Math.random() * 0.45), y,
        fall: Math.max(140, window.innerHeight - y - 26), dur,
        dx: (Math.random() * 2 - 1) * 80, rot: (Math.random() * 2 - 1) * 560,
        c: COLORS[Math.floor(Math.random() * COLORS.length)], sz: 14 + Math.random() * 12,
      }
      setDrops(d => [...d.slice(-14), drop])
      setTimeout(() => setDrops(d => d.filter(g => g.id !== id)), dur * 1000 + 120)
    }, 620)
    return () => clearInterval(t)
  }, [])

  const openDoor = useCallback((n, e) => {
    if (n === XMAS_DAY && !isXmasUnlocked()) {
      setShake(n); setTimeout(() => setShake(s => (s === n ? null : s)), 700)
      setToast('🎄 Cette case s\u2019ouvrira toute seule le 25 décembre !')
      setTimeout(() => setToast(''), 2800)
      return
    }
    const r = e?.currentTarget?.getBoundingClientRect?.()
    const fx = r ? r.left + r.width / 2 - window.innerWidth / 2 : 0
    const fy = r ? r.top + r.height / 2 - window.innerHeight * 0.46 : 0
    const already = openedRef.current.includes(n)
    if (!already) {
      const next = [...openedRef.current, n]
      openedRef.current = next
      if (ignoredRef.current.delete(n)) saveIgnored()
      setOpened(next); persistLocal(next, resetKeyRef.current)
      setBurst(n); setTimeout(() => setBurst(b => (b === n ? null : b)), 1600)
      if (SATURDAYS.includes(n)) setSantaRun(x => x + 1)
      if (navigator.vibrate) { try { navigator.vibrate([15, 40, 25]) } catch { /* ignore */ } }
      scheduleWrite()
    }
    setTimeout(() => setUnbox({ n, fx, fy, k: rid() }), already ? 0 : 620)
  }, [persistLocal, scheduleWrite])

  // Le 25 décembre (et après) : la case 25 s'ouvre toute seule, avec la grande animation une fois.
  useEffect(() => {
    if (!xmasUnlocked) return
    let shown = false
    try { shown = localStorage.getItem('advent_2026_xmas_shown') === '1' } catch { /* ignore */ }
    const t = setTimeout(() => {
      if (!openedRef.current.includes(XMAS_DAY) || !shown) {
        try { localStorage.setItem('advent_2026_xmas_shown', '1') } catch { /* ignore */ }
        const el = document.querySelector('[data-day="25"]')
        openDoor(XMAS_DAY, el ? { currentTarget: el } : undefined)
      }
    }, 1200)
    return () => clearTimeout(t)
  }, [xmasUnlocked, openDoor])

  const doReset = useCallback(() => {
    // Referme toutes les cases SUR CE NAVIGATEUR seulement (aucune écriture serveur).
    ignoredRef.current = new Set([...openedRef.current, ...serverOpenedRef.current])
    saveIgnored()
    openedRef.current = []
    setOpened([]); persistLocal([], resetKeyRef.current)
    setConfirmReset(false); setUnbox(null)
  }, [persistLocal])

  const today = new Date()
  const todayNum = today.getFullYear() === YEAR && today.getMonth() === MONTH ? today.getDate() : 0
  const count = opened.length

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
        <div className="xm-hills" />
        <div className="xm-trees">
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i} className="xm-tree" style={{ left: `${4 + i * 11.5}%`, transform: `scale(${0.6 + (i % 3) * 0.25})` }} />
          ))}
        </div>
      </div>

      {/* ---------- PÈRE NOËL · TRAÎNEAU RENKI CONNECTED ---------- */}
      <div className="xm-santa-lane" aria-hidden="true">
        <div className="xm-santa" key={santaRun}>
          <div className="xm-santa-inner">
            <div className="xm-reindeer xm-r3"><Reindeer /></div>
            <div className="xm-reindeer xm-r2"><Reindeer /></div>
            <div className="xm-reindeer xm-r1"><Reindeer nose /></div>
            <div className="xm-rope" />
            <div className="xm-sleigh" ref={sleighRef}>
              <div className="xm-sleigh-body">
                <span className="xm-sleigh-gift xm-g1">🎁</span>
                <span className="xm-sleigh-gift xm-g2">🎁</span>
                <span className="xm-sleigh-gift xm-g3">🎀</span>
                <span className="xm-sleigh-name">RENKI CONNECTED</span>
              </div>
              <div className="xm-sleigh-curl" />
              <div className="xm-sleigh-runner" />
              <div className="xm-santa-fig">
                <span className="xm-santa-hat" />
                <span className="xm-santa-face" />
                <span className="xm-santa-beard" />
                <span className="xm-santa-arm" />
              </div>
            </div>
            <span className="xm-sparkles">
              {Array.from({ length: 8 }, (_, i) => <i key={i} style={{ '--i': i }} />)}
            </span>
          </div>
        </div>
      </div>
      <div className="xm-drops" aria-hidden="true">
        {drops.map(g => (
          <span key={g.id} className="xm-drop"
            style={{ left: g.x, top: g.y, '--fall': `${g.fall}px`, '--dx': `${g.dx}px`, '--rot': `${g.rot}deg`,
              '--dur': `${g.dur}s`, '--c': g.c, '--sz': `${g.sz}px` }}>
            <i />
          </span>
        ))}
      </div>

      {/* ---------- EN-TÊTE ---------- */}
      <header className="xm-header">
        <div className="xm-ribbon">🎄 Noël 2026 🎄</div>
        <h1 className="xm-title">Calendrier de l'Avent</h1>
        <div className="xm-prize">
          <span className="xm-prize-ico">🎟️</span>
          <span className="xm-prize-txt">Jusqu'à <b className="xm-prize-num">{TOTAL_PRIZE}€</b> de chèques cadeaux à récupérer</span>
          <span className="xm-prize-shine" />
        </div>
        <div className="xm-sat">
          ⭐ 4 samedis spéciaux <b>Meilleur Vendeur</b> ·
          {SATURDAYS.map(d => (
            <span key={d} className={`xm-sat-pill ${d === todayNum ? 'xm-sat-live' : ''}`}>{d} déc.</span>
          ))}
        </div>
        <div className="xm-counter">
          <span className="xm-counter-num">{count}</span>
          <span className="xm-counter-lbl">case{count > 1 ? 's' : ''} ouverte{count > 1 ? 's' : ''} sur {DAYS}</span>
        </div>
      </header>

      {/* ---------- CALENDRIER ---------- */}
      <main className="xm-main">
        <div className="xm-calendar">
          <div className="xm-cal-glow" aria-hidden="true" />
          <div className="xm-cal-month">Décembre 2026</div>
          <div className="cal-head">
            {WEEK.map((w, i) => <span key={w} className={i >= 5 ? 'cal-we' : ''}>{w}</span>)}
          </div>
          <div className="cal-grid">
            {Array.from({ length: FIRST_OFFSET }, (_, i) => <span key={`a${i}`} className="cd-empty">❄</span>)}
            {Array.from({ length: DAYS }, (_, i) => {
              const n = i + 1
              const locked = n === XMAS_DAY && !xmasUnlocked
              const isOpen = opened.includes(n) && !locked
              const isSat = SATURDAYS.includes(n)
              return (
                <button key={n}
                  data-day={n}
                  className={`cd cd-${themeOf(n)} ${isOpen ? 'cd-open' : ''} ${locked ? 'cd-locked' : ''} ${shake === n ? 'cd-shake' : ''} ${n === todayNum ? 'cd-today' : ''} ${burst === n ? 'cd-burst' : ''}`}
                  onClick={e => openDoor(n, e)}
                  aria-label={`${DAY_LONG[dateOf(n).getDay()]} ${n} décembre${isSat ? ' — samedi spécial Meilleur Vendeur' : ''}${isOpen ? ' (ouverte)' : ''}`}>
                  <span className="cd-inner">
                    <span className="cd-glow" />
                    <span className="cd-mini">{n}</span>
                    <span className="cd-emoji">{emojiOf(n)}</span>
                  </span>
                  <span className="cd-leaf cd-leaf-l"><span className="cd-face" /></span>
                  <span className="cd-leaf cd-leaf-r"><span className="cd-face" /></span>
                  <span className="cd-tag"><span className="cd-num">{n}</span></span>
                  {isSat && <span className="cd-badge">⭐</span>}
                  {locked && <span className="cd-lock">🔒</span>}
                  {burst === n && (
                    <span className="cd-confetti" aria-hidden="true">
                      {Array.from({ length: 12 }, (_, k) => (
                        <i key={k} style={{ '--a': `${k * 30}deg`, '--d': `${0.2 + (k % 4) * 0.08}s` }} />
                      ))}
                    </span>
                  )}
                </button>
              )
            })}
            {Array.from({ length: TRAILING }, (_, i) => <span key={`z${i}`} className="cd-empty">❄</span>)}
            {/* ouvreurs : tirent sur la porte du 1er et du 31 */}
            <div className="sm-slot sm-slot-first" aria-hidden="true"><Snowman name={names[0]} kind="open" c={0} style={{ '--dir': 1 }} /></div>
            <div className="sm-slot sm-slot-last" aria-hidden="true"><Snowman name={names[1]} kind="open" c={1} style={{ '--dir': -1, animationDelay: '-2.2s' }} /></div>
          </div>
          {/* grimpeurs sur les bords du calendrier + un qui salue sur le dessus */}
          <Snowman name={names[2]} kind="climb" c={2} className="sm-climb-l" />
          <Snowman name={names[3]} kind="climb" c={3} className="sm-climb-r" />
          <Snowman name={names[4]} kind="wave" c={4} className="sm-top-wave" />
        </div>

        {/* ---------- SCÈNE DES BONSHOMMES DE NEIGE ---------- */}
        <div className="sm-ground" aria-hidden="true">
          <div className="sm-snowbank" />
          <Snowman name={names[5]} kind="duelA" c={5} className="sm-pos-a" />
          <Snowman name={names[6]} kind="duelB" c={0} className="sm-pos-b" />
          <span className="sb-path sb-path-1"><span className="sb-x"><i className="snowball" /></span></span>
          <span className="sb-path sb-path-2"><span className="sb-x"><i className="snowball" /></span></span>
          <span className="sb-splash sb-splash-b" /><span className="sb-splash sb-splash-a" />
          <Snowman name={names[7]} kind="wave" c={1} className="sm-pos-w" />
          <Snowman name={names[8]} kind="build" c={2} className="sm-pos-build" />
          <div className="mini-sm">
            <span className="mini-b1" /><span className="mini-b2" /><span className="mini-b3"><i /></span>
            <span className="mini-poof" />
          </div>
        </div>
      </main>
      {toast && <div className="xm-toast" role="status">{toast}</div>}

      <footer className="xm-footer">
        <button className="xm-reset" onClick={() => setConfirmReset(true)}>↺ Tout refermer</button>
        <span className="xm-status">
          {!isConfigured ? '📴 Local' : syncErr ? `⚠️ ${errCode}` : online ? '🟢 Partagé en direct' : '🟡 Connexion…'}
        </span>
        <span className="xm-version">{APP_VERSION}</span>
      </footer>

      {unbox && <Unbox key={unbox.k} data={unbox} onClose={() => setUnbox(null)} />}

      {confirmReset && (
        <div className="xm-modal" onClick={() => setConfirmReset(false)}>
          <div className="xm-card" onClick={e => e.stopPropagation()}>
            <div className="xm-card-gift">🧹</div>
            <div className="xm-card-day">Tout refermer&nbsp;?</div>
            <div className="xm-card-txt">Les {DAYS} cases seront refermées <b>sur ce navigateur uniquement</b>. Les autres ne sont pas touchés.</div>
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

/* ---------- Scène 3D : le cadeau sort de la case, arrive, tremble, s'ouvre ---------- */
function Unbox({ data, onClose }) {
  const { n, fx, fy } = data
  const d = dateOf(n)
  const isSat = SATURDAYS.includes(n)
  const special = SPECIAL[n]
  const [canClose, setCanClose] = useState(false)
  useEffect(() => { const t = setTimeout(() => setCanClose(true), 1900); return () => clearTimeout(t) }, [])

  const parts = useMemo(() => {
    const PC = ['#ffd24a', '#ff5d72', '#7cf0b0', '#a786ff', '#ffffff', '#6cc8ff']
    const rnd = (i, k) => { const x = Math.sin(i * 91.7 + k * 13.3) * 10000; return x - Math.floor(x) }
    return Array.from({ length: 38 }, (_, i) => ({
      a: `${(i / 38) * 360 + rnd(i, 1) * 10}deg`,
      d: `${110 + rnd(i, 2) * 170}px`,
      w: `${5 + rnd(i, 3) * 8}px`, h: `${6 + rnd(i, 4) * 12}px`,
      br: i % 3 === 0 ? '50%' : '2px',
      pc: PC[i % PC.length],
      spin: `${(rnd(i, 5) * 2 - 1) * 720}deg`,
      dl: `${rnd(i, 6) * 0.18}s`,
    }))
  }, [])

  return (
    <div className={`ub ub-${themeOf(n)}`} onClick={() => canClose && onClose()}
      style={{ '--fx': `${fx}px`, '--fy': `${fy}px` }} role="dialog" aria-label={`Case du ${n} décembre`}>
      <div className="ub-rays" />
      <div className="ub-flash" />
      <div className="ub-stage">
        <div className="ub-mover">
          <div className="ub-cube">
            <div className="ub-face ub-front" />
            <div className="ub-face ub-back" />
            <div className="ub-face ub-right" />
            <div className="ub-face ub-left" />
            <div className="ub-face ub-bottom" />
            <div className="ub-inside" />
            <div className="ub-lid">
              <div className="ub-lf ub-lfront" />
              <div className="ub-lf ub-lback" />
              <div className="ub-lf ub-lright" />
              <div className="ub-lf ub-lleft" />
              <div className="ub-ltop" />
              <div className="ub-bow"><i /><i /></div>
            </div>
          </div>
        </div>
      </div>
      <div className="ub-parts">
        {parts.map((p, i) => (
          <i key={i} style={{ '--a': p.a, '--d': p.d, '--w': p.w, '--h': p.h, '--br': p.br, '--pc': p.pc, '--spin': p.spin, '--dl': p.dl }} />
        ))}
      </div>
      <div className="ub-prize">{emojiOf(n)}</div>
      <div className="ub-text" onClick={e => e.stopPropagation()}>
        <div className="ub-date">{DAY_LONG[d.getDay()]} {n} décembre</div>
        {isSat ? (
          <>
            <div className="ub-satbadge">👑 MEILLEUR VENDEUR</div>
            <div className="ub-msg">Samedi spécial — donne tout aujourd'hui&nbsp;! ⭐</div>
          </>
        ) : n === XMAS_DAY ? (
          <>
            <div className="ub-title">{XMAS_SURPRISE.title}</div>
            <div className="ub-msg">{XMAS_SURPRISE.msg}</div>
          </>
        ) : special ? (
          <>
            <div className="ub-title">{special}</div>
            <div className="ub-msg">{n === 31 ? 'Merci pour cette année incroyable 🥂' : 'Belles fêtes à toute l’équipe 🎄'}</div>
          </>
        ) : (
          <>
            <div className="ub-title">Case {n} ouverte&nbsp;!</div>
            <div className="ub-msg">Joyeux Noël 🎄</div>
          </>
        )}
        <button className="ub-btn" onClick={onClose}>Fermer</button>
      </div>
      {canClose && <button className="ub-x" onClick={onClose} aria-label="Fermer">✕</button>}
    </div>
  )
}

/* Bonhomme de neige 3D (boules ombrées), prénom sur le ventre, animation selon `kind` */
function Snowman({ name, kind, c = 0, className = '', style }) {
  const col = SM_COLORS[c % SM_COLORS.length]
  return (
    <div className={`sm sm-${kind} ${className}`} style={{ '--hat': col.hat, '--scarf': col.scarf, ...style }}>
      <div className="sm-fig">
        <span className="sm-shadow" />
        <span className="sm-arm sm-arm-l" />
        <span className="sm-arm sm-arm-r" />
        <span className="sm-bottom"><span className="sm-name">{name}</span></span>
        <span className="sm-mid"><i /><i /></span>
        <span className="sm-scarf" />
        <span className="sm-head">
          <span className="sm-eye sm-eye-l" /><span className="sm-eye sm-eye-r" />
          <span className="sm-nose" /><span className="sm-mouth" />
        </span>
        <span className="sm-hat" />
      </div>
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
