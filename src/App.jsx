import { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import { createPortal } from 'react-dom'
import NoelSurprise from './Noel'
import { db, isConfigured, doc, setDoc, onSnapshot, increment } from './firebase'
import {
  YEAR, MONTH, DAYS, ENVELOPE, GOAL, TEAM, PLANS, TIERS, LAUNCH_END, CLOSED_DAY, ENV_TOP, ENV_TEAM,
  TOP_DAY, PHONE, ACC, inPhone, inAcc, tierAt, AVIS, isAvis, BOOSTS, isBoost, boostC, boostX,
  valD, objectiveOf, boostOf, isUnlocked, unlockAt, isLaunch, rowOf, compute, eur,
} from './challenge'

const APP_VERSION = 'v89 · Noël 2026 · challenge lignes'
const DOC_ID = 'state'
const LS_KEY = 'advent_2026_v1'
const LS_IGNORED = 'advent_2026_ignored' // cases refermées sur CE navigateur uniquement
const LS_ADMIN = 'advent_2026_admin_2208'      // ce navigateur peut saisir les lignes
const LS_AUTO = 'advent_2026_auto'        // dernière case ouverte automatiquement (1re visite du jour)
const EXTRAS = [
  { k: 'p', ico: '📱', price: 'Tél.', data: 'téléphone', on: inPhone, reveal: PHONE.from },
  { k: 'x', ico: '🎧', price: 'Access.', data: 'accessoire', on: inAcc, reveal: Math.min(ACC.from, ...Object.keys(ACC.extra || {}).map(Number)) },
]
// Jour surprise « Avis Google » : la carte avis remplace les forfaits (dévoilée à l'ouverture de la case)
const AVIS_PLAN = { k: 'g', ico: '⭐', price: 'Avis', data: 'avis Google' }
const plansOf = (d, now) => isAvis(d) ? (isUnlocked(d, now) ? [AVIS_PLAN, ...PLANS] : []) : isBoost(d) && isUnlocked(d, now) ? [...PLANS, AVIS_PLAN] : PLANS
const BoostBanner = ({ d }) => (
  <div className="xm-boost"><b>🚀 JOURNÉE SURPRISE BOOSTÉE !</b>{boostX(d) > 1 ? <span>Aujourd’hui <b>tous les forfaits sont doublés ×{boostX(d)}</b> · chaque <b>avis Google</b> rapporte <b>+{BOOSTS[d].g} €</b> en plus</span>
    : boostC(d) ? <span>Aujourd’hui la ligne <b>14,99 €</b> rapporte <b>{BOOSTS[d].c} €</b> · chaque <b>avis Google</b> rapporte <b>{BOOSTS[d].g} €</b> en plus de tes forfaits</span>
    : <span>Aujourd’hui chaque <b>avis Google</b> rapporte <b>+{BOOSTS[d].g} €</b> en plus du challenge en cours ⭐</span>}</div>
)
const ADMIN_CODE = '2208'

const WEEK = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
const DAY_LONG = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const dateOf = n => new Date(YEAR, MONTH, n)
const FIRST_OFFSET = (dateOf(1).getDay() + 6) % 7          // 1er déc. 2026 = mardi → 1 case vide
const TRAILING = (7 - ((FIRST_OFFSET + DAYS) % 7)) % 7
const SATURDAYS = Array.from({ length: DAYS }, (_, i) => i + 1).filter(n => dateOf(n).getDay() === 6)
const SPECIAL = { 24: 'Réveillon de Noël', 25: 'Joyeux Noël', 31: 'Réveillon du Nouvel An' }

// ---- Case du 25 décembre : contenu provisoire, à remplacer quand Renki aura donné la surprise.
const XMAS_DAY = CLOSED_DAY
const XMAS_SURPRISE = { emoji: '🎁', title: 'Joyeux Noël', msg: 'La grande surprise de Noël sera dévoilée ici 🎅' }

const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }
const SM_COLORS = [
  { hat: '#e03049', scarf: '#e03049' }, { hat: '#1f8a55', scarf: '#2fbf71' }, { hat: '#3b6fd8', scarf: '#4fb3ff' },
  { hat: '#7c4dff', scarf: '#a786ff' }, { hat: '#d99c10', scarf: '#ffd24a' }, { hat: '#e0569b', scarf: '#ff7ab6' },
]

// Petits pictos tech + Noël sur les cases (le samedi ne se distingue pas : l'enveloppe reste secrète)
const SURPRISES = [
  '📱', '🎁', '🎧', '🔋', '📶', '⌚', '🎄', '💡', '🛰️', '🔔', '📲', '🎀', '💾', '❄️', '🔌', '🎅',
  '📡', '⭐', '🕹️', '🎶', '🛷', '📸', '🌐', '⛄', '🎁', '💳', '🍾', '💎', '🎉', '✨', '🥂',
]
const emojiOf = n => (n === XMAS_DAY ? XMAS_SURPRISE.emoji : SURPRISES[n - 1])
const themeOf = n => (SPECIAL[n] ? 'gold' : n % 2 ? 'red' : 'green')

const rid = () => Math.random().toString(36).slice(2)
const pad2 = v => String(v).padStart(2, '0')
const countdown = ms => {
  if (ms <= 0) return 'maintenant'
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60), j = Math.floor(h / 24)
  if (j >= 1) return `${j} j ${h % 24} h`
  return h >= 1 ? `${h} h ${pad2(m % 60)}` : `${Math.max(1, m)} min`
}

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
  const noelPreview = typeof window !== 'undefined' && /[?&]noel=1\b/.test(window.location.search)
  const [noel, setNoel] = useState(noelPreview)   // 🎄 surprise du 25 décembre (cadeau + enveloppe + virement)
  const [confirmReset, setConfirmReset] = useState(false)
  const [santaRun, setSantaRun] = useState(0)
  const [drops, setDrops] = useState([])         // cadeaux lâchés par le traîneau
  const sleighRef = useRef(null)
  const [toast, setToast] = useState('')
  const [shake, setShake] = useState(null)
  const [now, setNow] = useState(() => Date.now())
  const [sales, setSales] = useState({})
  const [notifs, setNotifs] = useState([])
  const [isAdmin, setIsAdmin] = useState(() => { try { return localStorage.getItem(LS_ADMIN) === '1' } catch { return false } })
  const [askCode, setAskCode] = useState(false)
  const [planOpen, setPlanOpen] = useState(false)
  const [extOpen, setExtOpen] = useState(false)
  const [code, setCode] = useState('')
  const [codeErr, setCodeErr] = useState(false)
  const submitCode = e => {
    e?.preventDefault?.()
    if (code.trim().toLowerCase() === ADMIN_CODE) {
      try { localStorage.setItem(LS_ADMIN, '1') } catch { /* ignore */ }
      setIsAdmin(true); setAskCode(false); setCode(''); setCodeErr(false)
    } else setCodeErr(true)
  }
  const leaveAdmin = () => { try { localStorage.removeItem(LS_ADMIN) } catch { /* ignore */ } setIsAdmin(false) }
  const names = useMemo(() => shuffle(TEAM), [])

  // Horloge : déverrouille les cases à 9h00 et fait tourner le compte à rebours
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 20000); return () => clearInterval(t) }, [])

  // Activation du mode saisie sur CE navigateur : ?admin=renki2026 (et ?admin=off pour le retirer)
  useEffect(() => {
    try {
      const u = new URL(window.location.href)
      const v = u.searchParams.get('admin')
      if (v === null) return
      if (v === ADMIN_CODE) { localStorage.setItem(LS_ADMIN, '1'); setIsAdmin(true) }
      if (v === 'off') { localStorage.removeItem(LS_ADMIN); setIsAdmin(false) }
      u.searchParams.delete('admin')
      window.history.replaceState(null, '', u.pathname + (u.search || '') + u.hash)
    } catch { /* ignore */ }
  }, [])

  const openedRef = useRef(opened)
  const resetKeyRef = useRef(resetKey)
  useEffect(() => { openedRef.current = opened }, [opened])
  useEffect(() => { resetKeyRef.current = resetKey }, [resetKey])

  // « Tout refermer » ne touche QUE ce navigateur
  const ignoredRef = useRef(new Set((() => { try { return JSON.parse(localStorage.getItem(LS_IGNORED) || '[]') } catch { return [] } })()))
  const saveIgnored = () => { try { localStorage.setItem(LS_IGNORED, JSON.stringify([...ignoredRef.current])) } catch { /* ignore */ } }
  const serverOpenedRef = useRef([])

  const persistLocal = useCallback((o, rk) => {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ opened: o, resetKey: rk })) } catch { /* ignore */ }
  }, [])

  // ---------- Synchro Firebase (cases ouvertes) ----------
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

  // ---------- Notifications « +1 ligne » quand les ventes changent ----------
  const prevSalesRef = useRef(null)
  const pushNotifs = useCallback(next => {
    const prev = prevSalesRef.current
    prevSalesRef.current = next
    if (!prev) return
    const items = []
    for (let d = 1; d <= DAYS; d++) {
      for (const name of TEAM) {
        const a = rowOf(prev, d, name), b = rowOf(next, d, name)
        for (const p of [...PLANS, ...EXTRAS, AVIS_PLAN]) {
          const diff = b[p.k] - a[p.k]
          if (diff > 0) items.push({ id: rid(), txt: p.k === 'g' ? `+${diff} avis Google ⭐` : `+${diff} ligne${diff > 1 ? 's' : ''} ${p.data}`, who: name, c: p.k })
        }
      }
    }
    if (!items.length) return
    const add = items.slice(-3)
    setNotifs(n => [...n.slice(-2), ...add])
    add.forEach(it => setTimeout(() => setNotifs(n => n.filter(x => x.id !== it.id)), 4200))
  }, [])

  useEffect(() => {
    if (!isConfigured || !db) return
    const unsub = onSnapshot(doc(db, 'challenge', DOC_ID), snap => {
      setOnline(true)
      const d = snap.exists() ? snap.data() : null
      if (!d) return
      const srvSales = d.adventSales && typeof d.adventSales === 'object' ? d.adventSales : {}
      setSales(srvSales); pushNotifs(srvSales)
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
  }, [persistLocal, scheduleWrite, pushNotifs])

  useEffect(() => {
    const flush = () => { if (writeTimer.current) { clearTimeout(writeTimer.current); writeTimer.current = null; writeNow() } }
    const onVis = () => { if (document.hidden) flush() }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', flush)
    return () => { document.removeEventListener('visibilitychange', onVis); window.removeEventListener('pagehide', flush) }
  }, [writeNow])

  // ---------- Toujours la dernière version et des chiffres à jour sur tous les appareils ----------
  // (un smartphone qui garde l'onglet ouvert des jours gardait l'ancienne version du calcul)
  useEffect(() => {
    const cur = [...document.scripts].map(s => s.src).find(s => /assets\/index-/.test(s)) || ''
    let hiddenAt = 0
    const busy = () => !!document.querySelector('.ss, .rc')
    const check = async () => {
      try {
        const h = await fetch('/?v=' + Date.now(), { cache: 'no-store' }).then(r => r.text())
        const m = h.match(/assets\/index-[^"]+\.js/)
        if (m && cur && !cur.includes(m[0]) && !busy()) location.reload()
      } catch (e) { /* hors ligne : on réessaiera */ }
    }
    const onVis = () => {
      if (document.hidden) { hiddenAt = Date.now(); return }
      if (hiddenAt && Date.now() - hiddenAt > 60000 && !busy()) location.reload()
      else check()
    }
    const iv = setInterval(check, 120000)
    document.addEventListener('visibilitychange', onVis)
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', onVis) }
  }, [])

  // ---------- Saisie des lignes (navigateur admin uniquement) ----------
  const salesRef = useRef(sales)
  useEffect(() => { salesRef.current = sales }, [sales])
  const todayRef = useRef(0)
  const changeLine = useCallback((day, name, k, delta) => {
    // aujourd'hui : tout le monde · jours passés : uniquement avec le code 2208
    const t = todayRef.current
    if (!(day === t || (isAdmin && day >= 1 && day < (t || DAYS + 1)))) return
    const cur = rowOf(salesRef.current, day, name)
    const nextRow = { ...cur, [k]: Math.max(0, cur[k] + delta) }
    if (nextRow[k] === cur[k]) return
    // heure à laquelle le vendeur a atteint son total du jour (départage : les 3 premiers à le faire)
    if (delta > 0 && (isAvis(day) ? k === 'g' : 'abcd'.includes(k))) nextRow.t = Date.now()
    const next = { ...salesRef.current, [day]: { ...(salesRef.current[day] || {}), [name]: nextRow } }
    salesRef.current = next
    setSales(next)
    if (!isConfigured || !db) return
    // écriture par INCRÉMENT côté serveur : deux appareils (ordi + smartphone) qui notent en même temps ne s'écrasent plus
    const patch = { [k]: increment(nextRow[k] - cur[k]) }
    if (nextRow.t !== cur.t) patch.t = nextRow.t
    setDoc(doc(db, 'challenge', DOC_ID), { adventSales: { [day]: { [name]: patch } }, adventSalesAt: Date.now() }, { merge: true })
      .then(() => { setSyncErr(false); setErrCode('') })
      .catch(e => { setSyncErr(true); setErrCode(e?.code || e?.message || 'inconnue') })
  }, [isAdmin])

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
    if (!isUnlocked(n)) {
      setShake(n); setTimeout(() => setShake(s => (s === n ? null : s)), 700)
      setToast(n === XMAS_DAY
        ? '🎄 Cette case s’ouvrira toute seule le 25 décembre à 9h00 !'
        : `🔒 Cette case s’ouvre le ${DAY_LONG[dateOf(n).getDay()]} ${n} décembre à 9h00`)
      setTimeout(() => setToast(''), 2800)
      return
    }
    const r = e?.currentTarget?.getBoundingClientRect?.()
    const fx = r ? r.left + r.width / 2 - window.innerWidth / 2 : 0
    const fy = r ? r.top + r.height / 2 - window.innerHeight * 0.40 : 0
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

  // 1re visite de la journée : la case du jour s'ouvre toute seule devant la personne (dès 9h00)
  const curDay = (() => { const t = new Date(now); return t.getFullYear() === YEAR && t.getMonth() === MONTH ? t.getDate() : 0 })()
  const curUnlocked = curDay > 0 && isUnlocked(curDay, now)
  useEffect(() => {
    if (!curUnlocked || noel) return
    const key = `${YEAR}-${MONTH + 1}-${curDay}`
    let done = false
    try { done = localStorage.getItem(LS_AUTO) === key } catch { /* ignore */ }
    if (done) return
    const t = setTimeout(() => {
      try { localStorage.setItem(LS_AUTO, key) } catch { /* ignore */ }
      const el = document.querySelector(`[data-day="${curDay}"]`)
      if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      setTimeout(() => openDoor(curDay, el ? { currentTarget: el } : undefined), el ? 650 : 0)
    }, 1300)
    return () => clearTimeout(t)
  }, [curUnlocked, curDay, openDoor, noel])

  const doReset = useCallback(() => {
    ignoredRef.current = new Set([...openedRef.current, ...serverOpenedRef.current])
    saveIgnored()
    openedRef.current = []
    setOpened([]); persistLocal([], resetKeyRef.current)
    setConfirmReset(false); setUnbox(null)
  }, [persistLocal])

  const today = new Date(now)
  const todayNum = today.getFullYear() === YEAR && today.getMonth() === MONTH ? today.getDate() : 0
  todayRef.current = todayNum
  const stats = useMemo(() => compute(sales, todayNum), [sales, todayNum])
  const nextLocked = Array.from({ length: DAYS }, (_, i) => i + 1).find(n => !isUnlocked(n, now))
  const bars = Math.min(5, Math.floor((stats.total / GOAL) * 5 + (stats.total > 0 ? 1 : 0)))
  const battery = Math.min(100, (stats.raw / ENVELOPE) * 100)

  return (
    <div className="xm">
      {/* ---------- DÉCOR ---------- */}
      <div className="xm-sky" aria-hidden="true">
        <div className="xm-aurora" />
        <div className="xm-moon" />
        {Array.from({ length: 40 }, (_, i) => (
          <span key={i} className={`xm-flake ${i % 5 === 0 ? 'xm-sim' : ''}`}
            style={{ left: `${(i * 2.5) % 100}%`, fontSize: `${7 + (i % 5) * 4}px`,
              animationDelay: `${(i % 10) * 1.2}s`, animationDuration: `${9 + (i % 6) * 2.5}s`,
              opacity: 0.3 + (i % 4) * 0.17 }}>
            {i % 5 === 0 ? '' : i % 3 === 0 ? '❅' : i % 3 === 1 ? '❆' : '•'}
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
                <span className="xm-sleigh-gift xm-g1">📱</span>
                <span className="xm-sleigh-gift xm-g2">🎁</span>
                <span className="xm-sleigh-gift xm-g3">🎧</span>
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
        <div className="xm-ribbon">🎄 Noël 2026 · Challenge Lignes 📱</div>
        <h1 className="xm-title">Calendrier de l'Avent</h1>
        <div className="xm-prize">
          <span className="xm-prize-ico">🎟️</span>
          <span className="xm-prize-txt">Jusqu'à <b className="xm-prize-num">{ENVELOPE} €</b> de chèques cadeaux à récupérer</span>
          <span className="xm-prize-shine" />
        </div>

        <div className="hud">
          <div className="hud-card hud-net">
            <div className="hud-top">
              <span className="hud-bars" aria-hidden="true">
                {[1, 2, 3, 4, 5].map(i => <i key={i} className={i <= bars ? 'on' : ''} style={{ height: `${30 + i * 14}%` }} />)}
              </span>
              <span className="hud-5g">5G</span>
            </div>
            <div className="hud-big"><b>{stats.total}</b><small> / {GOAL}</small></div>
            <div className="hud-lbl">lignes de l’équipe</div>
            <div className="hud-prog"><i style={{ width: `${Math.min(100, (stats.total / GOAL) * 100)}%` }} /></div>
          </div>
          <div className="hud-card hud-tier">
            <div className="hud-top"><span className="hud-chip">PALIER</span></div>
            <div className="hud-big"><b>{stats.tier.ab} €</b><small> · {stats.tier.c} €</small></div>
            <div className="hud-lbl">par ligne 200/300 Go · 350 Go<br />{stats.toNextTier > 0 ? `prochain palier dans ${stats.toNextTier} ligne${stats.toNextTier > 1 ? 's' : ''}` : 'palier maximum 🔥'}</div>
            <div className="hud-tiers">{TIERS.map(t => <span key={t.ab} className={t.ab === stats.tier.ab ? 'on' : ''}>{t.ab} €</span>)}</div>
          </div>
          <div className="hud-card hud-bat">
            <div className="hud-top">
              <span className="hud-battery" aria-hidden="true"><i style={{ width: `${battery}%` }} /></span>
              <span className="hud-pct">{Math.round(battery)}%</span>
            </div>
            <div className="hud-big"><b>{eur(stats.shown)}</b></div>
            <div className="hud-lbl">gagnés sur {ENVELOPE} €</div>
          </div>
        </div>

        {todayNum > 0 && todayNum <= LAUNCH_END && (
          <div className="xm-launch">🚀 Semaine de lancement : le <b>14,99 € 350 Go Monde compte ×2</b> jusqu’au dimanche {LAUNCH_END} décembre</div>
        )}
        {nextLocked && (
          <div className="xm-counter">
            <span className="xm-counter-ico">⏰</span>
            <span className="xm-counter-lbl">Prochaine case : <b>{DAY_LONG[dateOf(nextLocked).getDay()]} {nextLocked}</b> à 9h00 · dans {countdown(unlockAt(nextLocked) - now)}</span>
          </div>
        )}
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
              const locked = !isUnlocked(n, now)
              const isOpen = opened.includes(n) && !locked
              return (
                <button key={n}
                  data-day={n}
                  className={`cd cd-${themeOf(n)} ${isOpen ? 'cd-open' : ''} ${locked ? 'cd-locked' : ''} ${shake === n ? 'cd-shake' : ''} ${n === todayNum ? 'cd-today' : ''} ${burst === n ? 'cd-burst' : ''}`}
                  onClick={e => openDoor(n, e)}
                  aria-label={`${DAY_LONG[dateOf(n).getDay()]} ${n} décembre${locked ? ' (s’ouvre à 9h00)' : isOpen ? ' (ouverte)' : ''}`}>
                  <span className="cd-inner">
                    <span className="cd-glow" />
                    <span className="cd-mini">{n}</span>
                    <span className="cd-emoji">{emojiOf(n)}</span>
                  </span>
                  <span className="cd-leaf cd-leaf-l"><span className="cd-face" /></span>
                  <span className="cd-leaf cd-leaf-r"><span className="cd-face" /></span>
                  <span className="cd-tag"><span className="cd-num">{n}</span></span>
                  {n !== XMAS_DAY && <span className="cd-prize">🏆 +{TOP_DAY} €</span>}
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
            <div className="sm-slot sm-slot-first" aria-hidden="true"><Snowman name={names[0]} kind="open" c={0} style={{ '--dir': 1 }} /></div>
            <div className="sm-slot sm-slot-last" aria-hidden="true"><Snowman name={names[1]} kind="open" c={1} style={{ '--dir': -1, animationDelay: '-2.2s' }} /></div>
          </div>
          <Snowman name={names[2]} kind="climb" c={2} className="sm-climb-l" />
          <Snowman name={names[3]} kind="climb" c={3} className="sm-climb-r" />
          <Snowman name={names[4]} kind="wave" c={4} className="sm-top-wave" phone />
        </div>

        {/* ---------- SCÈNE DES BONSHOMMES DE NEIGE ---------- */}
        <div className="sm-ground" aria-hidden="true">
          <div className="sm-snowbank" />
          <Snowman name={names[5]} kind="duelA" c={5} className="sm-pos-a" phone />
          <Snowman name={names[6]} kind="duelB" c={0} className="sm-pos-b" phone />
          <span className="sb-path sb-path-1"><span className="sb-x"><i className="snowball" /></span></span>
          <span className="sb-path sb-path-2"><span className="sb-x"><i className="snowball" /></span></span>
          <span className="sb-splash sb-splash-b" /><span className="sb-splash sb-splash-a" />
          <Snowman name={names[7]} kind="wave" c={1} className="sm-pos-w" phone />
          <Snowman name={names[8]} kind="build" c={2} className="sm-pos-build" phone />
          <div className="mini-sm">
            <span className="mini-b1" /><span className="mini-b2" /><span className="mini-b3"><i /></span>
            <span className="mini-poof" />
          </div>
        </div>

        <Rules />
        <Leaderboard stats={stats} sales={sales} isAdmin={isAdmin} todayNum={todayNum} now={now} onChange={changeLine} onAskCode={() => { setAskCode(true); setCodeErr(false) }} />
      </main>


      {toast && <div className="xm-toast" role="status">{toast}</div>}
      <div className="xm-notifs" aria-live="polite">
        {notifs.map(n => (
          <div key={n.id} className={`xm-notif xm-notif-${n.c}`}>
            <span className="xm-notif-app">📲</span>
            <span className="xm-notif-body"><b>{n.who}</b><small>{n.txt}</small></span>
          </div>
        ))}
      </div>

      {isAdmin && planOpen && createPortal(<Planning stats={stats} todayNum={todayNum} onClose={() => setPlanOpen(false)} />, document.body)}
      {isAdmin && extOpen && createPortal(<Extraction stats={stats} todayNum={todayNum} onClose={() => setExtOpen(false)} />, document.body)}
      <footer className="xm-footer">
        {isAdmin
          ? <button className="xm-lock xm-lock-on" onClick={leaveAdmin} title="Verrouiller les jours passés" aria-label="Verrouiller les jours passés">🔓</button>
          : <button className="xm-lock" onClick={() => { setAskCode(true); setCodeErr(false) }} title="Corriger un jour passé" aria-label="Corriger un jour passé">🔒</button>}
        {isAdmin && <button className="xm-plan" onClick={() => setPlanOpen(true)}>🗓️ Mon planning</button>}
        {isAdmin && <button className="xm-plan" onClick={() => setExtOpen(true)}>📥 Extraction</button>}
        <button className="xm-reset" onClick={() => setConfirmReset(true)}>↺ Tout refermer</button>
        <span className="xm-status">
          {!isConfigured ? '📴 Local' : syncErr ? `⚠️ ${errCode}` : online ? '🟢 Partagé en direct' : '🟡 Connexion…'}
        </span>
        <span className="xm-version">{APP_VERSION}{isAdmin ? ' · 🔓 jours passés' : ''}</span>
      </footer>

      {unbox && unbox.n !== XMAS_DAY && <Unbox key={unbox.k} data={unbox} stats={stats} onClose={() => setUnbox(null)} />}
      {((unbox && unbox.n === XMAS_DAY) || noel) && createPortal(<NoelSurprise onClose={() => { setUnbox(null); setNoel(false) }} />, document.body)}
      {(noelPreview || (curDay >= XMAS_DAY && isUnlocked(XMAS_DAY, now))) && !noel && !(unbox && unbox.n === XMAS_DAY) && (
        <button className="nv-corner" onClick={() => setNoel(true)} aria-label="Revoir mon cadeau de Noël"><b>🎁</b> Mon cadeau de Noël</button>
      )}

      {askCode && (
        <div className="xm-modal" onClick={() => setAskCode(false)}>
          <form className="xm-card" onClick={e => e.stopPropagation()} onSubmit={submitCode}>
            <div className="xm-card-gift">🔒</div>
            <div className="xm-card-day">Corriger un jour passé</div>
            <div className="xm-card-txt">Les lignes du jour se saisissent librement. Pour modifier <b>un jour déjà passé</b>, entre le code (valable sur ce navigateur).</div>
            <input className="xm-code" type="password" inputMode="numeric" autoComplete="off" autoFocus value={code} onChange={e => { setCode(e.target.value); setCodeErr(false) }} placeholder="Code de verrouillage" aria-label="Code de saisie" />
            {codeErr && <div className="xm-code-err">Code incorrect</div>}
            <div className="xm-card-actions">
              <button type="button" className="xm-card-btn xm-ghost" onClick={() => setAskCode(false)}>Annuler</button>
              <button type="submit" className="xm-card-btn">Valider</button>
            </div>
          </form>
        </div>
      )}

      {confirmReset && (
        <div className="xm-modal" onClick={() => setConfirmReset(false)}>
          <div className="xm-card" onClick={e => e.stopPropagation()}>
            <div className="xm-card-gift">🧹</div>
            <div className="xm-card-day">Tout refermer&nbsp;?</div>
            <div className="xm-card-txt">Les {DAYS} cases seront refermées <b>sur ce navigateur uniquement</b>. Les autres ne sont pas touchés, et les lignes ne sont pas effacées.</div>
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

/* ---------- Règles du challenge ---------- */
function Rules() {
  return (
    <details className="rules">
      <summary>📜 Règles du challenge</summary>
      <ul>
        <li><b>Objectif du mois : {GOAL} lignes mobiles</b> en équipe · {ENVELOPE} € de chèques cadeaux.</li>
        <li>Forfaits éligibles : <b>9,99 € 200 Go</b>, <b>12,99 € 300 Go</b>, <b>14,99 € 350 Go Monde</b> et <b>19,99 € 250 Go avec smartphone</b>. Le <s>6,99 €</s> est exclu.</li>
        <li>Ce que rapporte une ligne selon les lignes déjà faites par l’équipe :
          <table className="rules-t"><thead><tr><th>Lignes équipe</th><th>9,99 · 12,99 · 19,99 €</th><th>14,99 € 350 Go Monde</th></tr></thead>
            <tbody>{TIERS.map(t => <tr key={t.ab}><td>{Number.isFinite(t.to) ? `${t.from} à ${t.to}` : `${t.from} et +`}</td><td>{t.ab} €</td><td>{t.c} €</td></tr>)}</tbody></table>
        </li>
        <li>Semaine de lancement (jusqu’au dim. {LAUNCH_END} déc.) : le <b>14,99 € compte double</b>.</li>
        <li>🏆 Chaque jour, <b>+{TOP_DAY} € au meilleur vendeur de la journée</b>. Comment on le désigne :
          <ol className="rules-rank">
            <li><b>1. Le nombre de lignes d’abord.</b> Celui qui a fait le plus de lignes gagne, quel que soit le forfait.</li>
            <li><b>2. Seulement si les lignes sont égales</b>, le forfait départage :
              <div className="rules-pts">
                <span className="rp-d">🥇 19,99 € 📱</span><span className="rp-sep">›</span>
                <span className="rp-c">🥈 14,99 €</span><span className="rp-sep">›</span>
                <span className="rp-ab">9,99 € = 12,99 €</span>
              </div>
              <small>À lignes égales, celui qui a le plus de 19,99 € passe devant, puis celui qui a le plus de 14,99 €. Le 9,99 € et le 12,99 € comptent pareil. Ça ne change pas les gains.</small>
            </li>
            <li><b>3. Toujours à égalité</b> (mêmes lignes, mêmes forfaits) : celui qui a vendu le plus de <b>📱 téléphones</b> passe devant, puis le plus d’<b>🎧 accessoires</b>.
            </li>
            <li><b>4. Tout identique</b> (lignes, forfaits, téléphones, accessoires) : les {TOP_DAY} € sont partagés (3 vendeurs max, arrondi à l’euro supérieur).</li>
          </ol>
          <div className="rules-ex">
            <div><span>A : 2 × 9,99 €</span><em>2 lignes</em><span>B : 1 × 19,99 €</span><em>1 ligne</em><b>➜ A gagne : 2 lignes battent 1 ligne, même un 19,99 €</b></div>
            <div><span>A : 2 × 9,99 €</span><em>2 lignes</em><span>B : 1 × 14,99 € + 1 × 19,99 €</span><em>2 lignes</em><b>➜ B gagne : mêmes lignes, B a un 19,99 €</b></div>
            <div><span>A : 1 × 14,99 €</span><em>1 ligne</em><span>B : 1 × 19,99 €</span><em>1 ligne</em><b>➜ B gagne : le 19,99 € passe devant</b></div>
            <div><span>A : 1 × 9,99 €</span><em>1 ligne</em><span>B : 1 × 12,99 €</span><em>1 ligne</em><b>➜ égalité, {TOP_DAY} € partagés</b></div>
            <div><span>A : 2 × 9,99 € + 1 📱</span><em>2 lignes</em><span>B : 2 × 9,99 € + 2 📱</span><em>2 lignes</em><b>➜ B gagne : mêmes lignes et forfaits, plus de téléphones</b></div>
          </div>
          <small>Les journées avis Google : on compte les lignes + les avis.</small>
        </li>
        <li>Chaque case s’ouvre <b>le jour J à 9h00</b>, avec l’objectif et les surprises du jour.</li>
        <li>On monte ensemble, mais chacun garde <b>ses propres gains</b>. Le total ne dépasse jamais {ENVELOPE} € (ajustement au prorata si besoin).</li>
        <li>Fermé le 25 décembre : la case s’ouvre toute seule avec la surprise de Noël 🎅</li>
      </ul>
    </details>
  )
}

/* ---------- Classement (visible par tous) + saisie ludique ---------- */
function Leaderboard({ stats, sales, isAdmin, todayNum, now, onChange, onAskCode }) {
  const medals = ['🥇', '🥈', '🥉']
  const [who, setWho] = useState(null)
  const [recap, setRecap] = useState(false)
  const [ext, setExt] = useState(false)
  const canSell = todayNum > 0 || isAdmin
  const rankOf = Object.fromEntries(stats.ranking.map(p => [p.name, p.place - 1]))
  const td = todayNum ? stats.days[todayNum] : null
  return (
    <section className="lb">
      <h2 className="lb-title">🏆 Classement</h2>
      {todayNum > 0 && isBoost(todayNum) && isUnlocked(todayNum, now) && <BoostBanner d={todayNum} />}
      {todayNum > 0 && ACC.extra && ACC.extra[todayNum] && isUnlocked(todayNum, now) && <div className="xm-boost"><b>🎧 JOURNÉE BOOST ACCESSOIRES !</b><span>Aujourd’hui <b>+{ACC.v} € par accessoire vendu</b> avec <b>plus de 8 € de marge</b></span></div>}
      {canSell && <div className="lb-hint">👆 Touche ton prénom pour ajouter tes lignes du jour</div>}
      <ol className="lb-list">
        {stats.ranking.map((p, i) => {
          const tr = todayNum ? rowOf(sales, todayNum, p.name) : { a: 0, b: 0, c: 0, g: 0 }
          const tl = tr.a + tr.b + tr.c + tr.d + tr.g
          return (
            <li key={p.name} className={`lb-row ${p.place <= 3 && p.lines + p.g > 0 ? 'lb-top' : ''} ${canSell ? 'lb-tap' : ''}`}
              onClick={canSell ? () => setWho(p.name) : undefined} role={canSell ? 'button' : undefined} tabIndex={canSell ? 0 : undefined}
              onKeyDown={canSell ? e => { if (e.key === 'Enter') setWho(p.name) } : undefined}>
              <span className="lb-rank">{p.lines + p.g > 0 && medals[p.place - 1] ? medals[p.place - 1] : p.place}</span>
              <span className="lb-name">{td && td.winners.includes(p.name) ? '🏆 ' : ''}{p.name}{tl > 0 && <em className="lb-today">+{tl} auj.</em>}</span>
              <span className="lb-lines">{p.lines} <small>ligne{p.lines > 1 ? 's' : ''}</small></span>
              <span className="lb-gain">{eur(p.gain)}{p.bonusGain > 0 && <small>{eur(p.lineGain * stats.scale)} + {eur(p.bonusGain * stats.scale)} {p.topGain > 0 ? '🏆' : '🎁'}</small>}</span>
              {canSell && <span className="lb-add" aria-hidden="true">＋</span>}
            </li>
          )
        })}
      </ol>
      {stats.scale < 1 && <div className="lb-note">Gains ajustés au prorata pour rester dans l’enveloppe de {ENVELOPE} €.</div>}
      <button className="lb-recap" onClick={() => setRecap(true)}>📋 Récap du mois · extraction</button>
      {isAdmin && <button className="lb-recap lb-ext" onClick={() => setExt(true)}>🔒 Extraction détaillée · qui a fait quoi</button>}
      {recap && createPortal(<Recap stats={stats} todayNum={todayNum} onClose={() => setRecap(false)} />, document.body)}
      {isAdmin && ext && createPortal(<Extraction stats={stats} todayNum={todayNum} onClose={() => setExt(false)} />, document.body)}
      {who && createPortal(<SellSheet key={who} name={who} stats={stats} sales={sales} isAdmin={isAdmin} todayNum={todayNum} now={now} rank={rankOf[who]}
        onChange={onChange} onClose={() => setWho(null)} onAskCode={onAskCode} />, document.body)}
    </section>
  )
}

/* ---------- Fiche de saisie d'un vendeur (cartes SIM à toucher) ---------- */
const CONFETTI = ['🎉', '✨', '⭐', '❄️', '📶', '🎁', '💚']
function SellSheet({ name, stats, sales, isAdmin, todayNum, now, rank, onChange, onClose, onAskCode }) {
  const maxDay = todayNum || DAYS
  const [day, setDay] = useState(todayNum || DAYS)
  // code 2208 saisi depuis la fiche : on passe directement sur la veille pour corriger
  const wasAdmin = useRef(isAdmin)
  useEffect(() => { if (isAdmin && !wasAdmin.current) setDay(Math.max(1, (todayNum || DAYS + 1) - 1)); wasAdmin.current = isAdmin }, [isAdmin, todayNum])
  const [pops, setPops] = useState([])
  const [bump, setBump] = useState('')
  useEffect(() => {
    const k = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    document.body.classList.add('xm-noscroll')
    return () => { window.removeEventListener('keydown', k); document.body.classList.remove('xm-noscroll') }
  }, [onClose])
  const editable = day === todayNum || (isAdmin && day < maxDay + (todayNum ? 0 : 1))
  const r = rowOf(sales, day, name)
  const dd = stats.days[day]
  const me = stats.per[name]
  const plans = plansOf(day, now)
  const unit = dd.avis ? 'avis' : 'ligne'
  const mine = dd.avis ? r.g : r.a + r.b + r.c + r.d
  const extras = EXTRAS.filter(e => e.on(day) && isUnlocked(e.reveal, now))
  const cards = [...plans, ...extras]
  const t = tierAt(stats.total + 1)
  const launch = isLaunch(day)
  const valueOf = k => (['a', 'b', 'c', 'd'].includes(k) ? boostX(day) : 1) * valueOf0(k)
  const valueOf0 = k => k === 'c' ? (boostC(day) ? BOOSTS[day].c : t.c * (launch ? 2 : 1)) : k === 'g' && isBoost(day) ? BOOSTS[day].g : k === 'p' ? PHONE.v : k === 'x' ? ACC.v : k === 'g' ? AVIS.v : k === 'd' ? valD(t) : t.ab
  const pct = dd.obj ? Math.min(100, Math.round(dd.M / dd.obj * 100)) : 0
  const left = Math.max(0, (dd.obj || 0) - dd.M)
  const pl_ = n => n > 1 && unit !== 'avis' ? 's' : ''
  const add = (pl, e) => {
    if (!editable) return
    onChange(day, name, pl.k, 1)
    try { navigator.vibrate?.(18) } catch { /* ignore */ }
    const id = rid()
    const box = e.currentTarget.getBoundingClientRect()
    const x = (e.clientX || box.left + box.width / 2) - box.left
    const conf = Array.from({ length: 7 }, (_, i) => ({ e: CONFETTI[(i + Math.floor(Math.random() * 7)) % 7], dx: Math.round((Math.random() - .5) * 140), dy: -60 - Math.round(Math.random() * 70), r: Math.round((Math.random() - .5) * 360) }))
    setPops(ps => [...ps, { id, k: pl.k, x, txt: `+${eur(valueOf(pl.k)).replace(',00', '')}`, conf }])
    setBump(pl.k); setTimeout(() => setBump(''), 260)
    setTimeout(() => setPops(ps => ps.filter(p => p.id !== id)), 1100)
  }
  return (
    <div className="ss-wrap" onClick={onClose}>
      <div className="ss" onClick={e => e.stopPropagation()} role="dialog" aria-label={`Lignes de ${name}`}>
        <div className="ss-grab" />
        <div className="ss-head">
          <div className="ss-avatar"><span>⛄</span><i>📱</i></div>
          <div className="ss-who">
            <b>{name}</b>
            <small>{rank != null ? `${rank + 1}${rank ? 'ᵉ' : 'ᵉʳ'} du classement · ` : ''}{me.lines} ligne{me.lines > 1 ? 's' : ''} ce mois · <b className="ss-tot">{eur(me.gain)}</b></small>
            {me.raw > 0 && <small className="ss-split">= {eur(me.lineGain * stats.scale)} de lignes{me.topGain > 0 ? ` + ${eur(me.topGain * stats.scale)} 🏆 meilleur vendeur ×${me.topDays}` : ''}{me.satGain > 0 ? ` + ${eur(me.satGain * stats.scale)} samedis` : ''}{me.phoneGain > 0 ? ` + ${eur(me.phoneGain * stats.scale)} 📱` : ''}{me.accGain > 0 ? ` + ${eur(me.accGain * stats.scale)} 🎧` : ''}{me.avisGain > 0 ? ` + ${eur(me.avisGain * stats.scale)} ⭐ avis` : ''}</small>}
          </div>
          <button className="ss-x" onClick={onClose} aria-label="Fermer">✕</button>
        </div>

        <div className="ss-day">
          {isAdmin ? (
            <>
              <button onClick={() => setDay(d => Math.max(1, d - 1))} aria-label="Jour précédent">‹</button>
              <select value={day} onChange={e => setDay(Number(e.target.value))}>
                {Array.from({ length: maxDay }, (_, i) => i + 1).map(n => (
                  <option key={n} value={n}>{DAY_LONG[dateOf(n).getDay()]} {n} déc.{n === todayNum ? ' (aujourd’hui)' : ''}</option>
                ))}
              </select>
              <button onClick={() => setDay(d => Math.min(maxDay, d + 1))} aria-label="Jour suivant">›</button>
            </>
          ) : (
            <span className="ss-today">📅 {todayNum ? <>Aujourd’hui · {DAY_LONG[dateOf(todayNum).getDay()]} {todayNum} déc.</> : 'Hors période'}</span>
          )}
        </div>

        <div className="ss-goal">
          <div className="ss-goal-top">
            <span>{dd.avis && plans.length ? '⭐ Avis Google de l’équipe' : day === todayNum ? '📶 Équipe aujourd’hui' : `📶 Équipe le ${day} déc.`}</span>
            <b>{dd.M} / {dd.obj || '—'}</b>
          </div>
          <div className="ss-bar"><i style={{ width: `${pct}%` }} /></div>
          <small>{dd.obj ? (left ? `Plus que ${left} ${unit}${pl_(left)} pour l’objectif du jour 💪` : 'Objectif du jour atteint ✅') : 'Boutique fermée'}{dd.winners.includes(name) ? (dd.live ? ` · 🏆 en tête aujourd’hui : +${TOP_DAY} € en direct (peut changer si quelqu’un passe devant)` : ' · 🏆 meilleur vendeur du jour') : ''}</small>
        </div>

        {isBoost(day) && plans.length > 3 && <BoostBanner d={day} />}
        {ACC.extra && ACC.extra[day] && extras.some(e => e.k === 'x') && <div className="xm-boost"><b>🎧 JOURNÉE BOOST ACCESSOIRES !</b><span><b>+{ACC.v} €</b> par accessoire vendu avec <b>plus de 8 € de marge</b></span></div>}
        {dd.avis && plans.length > 0 && <div className="ss-avis">⭐ Challenge Avis Google : <b>1 avis = {AVIS.v} €</b> · reste {eur(dd.avisLeft)} dans le budget du jour · et <b>tes forfaits comptent normalement</b> en plus 📶</div>}
        {cards.length === 0 && <div className="ss-wait">🎁 La case du jour s’ouvre à 9h00…</div>}
        <div className={`ss-sims ${cards.length === 1 ? 'ss-sims-1' : cards.length % 2 === 0 ? 'ss-sims-x' : ''}`}>
          {cards.map(pl => (
            <div key={pl.k} className={`ss-sim ss-sim-${pl.k} ${bump === pl.k ? 'ss-bump' : ''} ${!editable ? 'ss-off' : ''}`}>
              <button className="ss-sim-hit" onClick={e => add(pl, e)} disabled={!editable} aria-label={`Ajouter ${pl.price} ${pl.data}`}>
                <span className="ss-chip" />
                <span className="ss-price">{pl.ico ? `${pl.ico} ` : ''}{pl.price}</span>
                <span className="ss-data">{pl.data}</span>
                <span className="ss-val">{(pl.k === 'p' && dd.pLeft <= 0) || (pl.k === 'x' && dd.aLeft <= 0) ? 'enveloppe épuisée' : `+${eur(valueOf(pl.k)).replace(',00', '')}`}{['a', 'b', 'c', 'd'].includes(pl.k) && boostX(day) > 1 ? ' doublé 🚀' : pl.k === 'c' && boostC(day) ? ' 🚀' : pl.k === 'c' && launch ? ' (doublé)' : ''}</span>
                <span className="ss-tap">＋ ajouter</span>
              </button>
              <span className={`ss-count ${r[pl.k] ? 'on' : ''}`}>{r[pl.k]}</span>
              {editable && r[pl.k] > 0 && <button className="ss-minus" onClick={() => onChange(day, name, pl.k, -1)} aria-label={`Retirer ${pl.price}`}>−</button>}
              {pops.filter(p => p.k === pl.k).map(p => (
                <span key={p.id} className="ss-pop" style={{ left: p.x }}>
                  <b>{p.txt}</b>
                  {p.conf.map((c, j) => <i key={j} style={{ '--dx': `${c.dx}px`, '--dy': `${c.dy}px`, '--r': `${c.r}deg` }}>{c.e}</i>)}
                </span>
              ))}
            </div>
          ))}
        </div>

        <div className="ss-foot">
          <span className="ss-mine">{mine > 0 ? <>🔥 <b>{mine}</b> {unit}{pl_(mine)} {day === todayNum ? 'aujourd’hui' : `le ${day} déc.`}</> : day === todayNum ? `Pas encore ${dd.avis ? 'd’avis' : 'de ligne'} aujourd’hui… à toi de jouer 🚀` : `Aucune ${unit === 'avis' ? 'vente' : 'ligne'} le ${day} déc.`}</span>
          <button className="ss-done" onClick={onClose}>C’est noté ✓</button>
        </div>
        {!isAdmin && <button className="ss-past" onClick={() => onAskCode()}>🔒 Corriger la veille ou un autre jour</button>}
        <SellerDetail name={name} stats={stats} todayNum={todayNum} isAdmin={isAdmin} current={day} onPick={setDay} />
      </div>
    </div>
  )
}

/* ---------- Détail des ventes d'un vendeur, jour par jour ---------- */
const DETAIL_KEYS = [
  { k: 'a', lbl: '9,99 €', cls: 'a' }, { k: 'b', lbl: '12,99 €', cls: 'b' }, { k: 'c', lbl: '14,99 €', cls: 'c' },
  { k: 'd', lbl: '19,99 € 📱', cls: 'd' }, { k: 'g', lbl: '⭐ avis', cls: 'g' }, { k: 'gb', lbl: '⭐ avis', cls: 'g' }, { k: 'p', lbl: 'tél.', cls: 'p' }, { k: 'x', lbl: 'access.', cls: 'x' },
]
function SellerDetail({ name, stats, todayNum, isAdmin, current, onPick }) {
  const last = todayNum || DAYS
  const days = []
  for (let d = last; d >= 1; d--) {
    const r = stats.days[d]?.rows?.[name]
    if (r && DETAIL_KEYS.some(x => r[x.k] > 0)) days.push([d, r, stats.days[d]])
  }
  const p = stats.per[name]
  return (
    <div className="sd">
      <div className="sd-title">📋 Détail de ses ventes</div>
      {days.length === 0 ? <div className="sd-empty">Aucune vente enregistrée pour l’instant.</div> : (
        <>
          <div className="sd-chips sd-total">
            <span className="sd-tag">Total du mois</span>
            {DETAIL_KEYS.filter(x => p[x.k] > 0).map(x => <span key={x.k} className={`sd-chip sd-${x.cls}`}><b>{p[x.k]}</b> × {x.lbl}</span>)}
            <span className="sd-sum">{eur(p.gain)}</span>
          </div>
          <ul className="sd-list">
            {days.map(([d, r, dd]) => {
              const can = isAdmin || d === todayNum
              return (
                <li key={d} className={`sd-day ${d === current ? 'on' : ''} ${can ? 'sd-can' : ''}`} onClick={can ? () => onPick(d) : undefined}>
                  <div className="sd-date">
                    <b>{DAY_LONG[dateOf(d).getDay()].slice(0, 3)}. {d} déc.</b>
                    {d === todayNum && <em>aujourd’hui</em>}
                    {dd.avis && <em className="sd-avis">jour avis</em>}
                  </div>
                  <div className="sd-chips">
                    {DETAIL_KEYS.filter(x => r[x.k] > 0).map(x => <span key={x.k} className={`sd-chip sd-${x.cls}`}><b>{r[x.k]}</b> × {x.lbl}</span>)}
                  </div>
                  <div className="sd-gain">
                    {eur((r.lineG + r.bonusG) * stats.scale)}
                    {r.topG > 0 && <small>🏆 +{eur(r.topG * stats.scale)}{dd.live ? ' en direct' : ''}</small>}
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}

/* ---------- Planning secret du mois (visible uniquement avec le code) ---------- */
function Planning({ stats, todayNum, onClose }) {
  useEffect(() => {
    const k = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k); document.body.classList.add('xm-noscroll')
    return () => { window.removeEventListener('keydown', k); document.body.classList.remove('xm-noscroll') }
  }, [onClose])
  let cum = 0, total = 0
  const rows = []
  for (let d = 1; d <= DAYS; d++) {
    const avis = isAvis(d), closed = d === CLOSED_DAY, sat = SATURDAYS.includes(d)
    const obj = closed ? 0 : avis ? AVIS.days[d] : objectiveOf(d)
    const t = tierAt(cum + 1), launch = isLaunch(d)
    const lineEst = avis || closed ? 0 : obj * (0.7 * t.ab + 0.3 * t.c * (launch ? 2 : 1))
    const est = closed ? 0 : (avis ? AVIS.days[d] : lineEst) + TOP_DAY + (sat ? ENV_TOP + ENV_TEAM : 0)
    total += est
    rows.push({ d, avis, closed, sat, obj, t, launch, est, cumStart: cum, phone: inPhone(d), acc: inAcc(d), dd: stats.days[d] })
    if (!avis && !closed) cum += obj
  }
  const phoneBudget = PHONE.budget + Object.values(PHONE.refill || {}).reduce((s, v) => s + v, 0)
  const accBudget = ACC.budget + Object.values(ACC.extra || {}).reduce((s, v) => s + v, 0)
  const extra = phoneBudget + accBudget
  return (
    <div className="rc-wrap" onClick={onClose}>
      <div className="rc pl" onClick={e => e.stopPropagation()} role="dialog" aria-label="Mon planning">
        <div className="rc-head">
          <div><b>🗓️ Mon planning du mois</b><small>🔒 Visible uniquement avec le code · ce qui se déclenche chaque jour</small></div>
          <button className="ss-x" onClick={onClose} aria-label="Fermer">✕</button>
        </div>
        <div className="pl-legend">
          <span className="pl-tag pl-t-top">🏆 +{TOP_DAY} € meilleur vendeur</span>
          <span className="pl-tag pl-t-x2">🚀 14,99 € doublé</span>
          <span className="pl-tag pl-t-sat">💰 Samedi {ENV_TOP} € + {ENV_TEAM} €</span>
          <span className="pl-tag pl-t-avis">⭐ Avis Google</span>
          <span className="pl-tag pl-t-tel">📱 Téléphones +{PHONE.v} €</span>
          <span className="pl-tag pl-t-acc">🎧 Accessoires +{ACC.v} €</span>
        </div>
        <ul className="pl-list">
          {rows.map(r => {
            const dt = dateOf(r.d), past = todayNum && r.d < todayNum, today = r.d === todayNum
            const dd = r.dd
            return (
              <li key={r.d} className={`pl-day ${today ? 'pl-today' : ''} ${past ? 'pl-past' : ''} ${r.closed ? 'pl-closed' : ''} ${r.sat ? 'pl-sat' : ''} ${dt.getDay() === 1 ? 'pl-week' : ''}`}>
                <div className="pl-date"><b>{DAY_LONG[dt.getDay()].slice(0, 3)}.</b><span>{r.d}</span>{today && <em>auj.</em>}</div>
                <div className="pl-body">
                  <div className="pl-obj">
                    {r.closed ? <b>🎄 Fermé · case de Noël (contenu à me donner)</b>
                      : r.avis ? <><b>⭐ Challenge Avis Google</b> · objectif {r.obj} avis · 1 avis = {AVIS.v} € (budget {AVIS.days[r.d]} €) · forfaits comptés en plus</>
                      : <><b>{r.obj} lignes</b> · ligne {eur(r.t.ab)} / 14,99 € {eur(r.t.c * (r.launch ? 2 : 1))} · cumul prévu {r.cumStart + r.obj}</>}
                  </div>
                  {!r.closed && (
                    <div className="pl-tags">
                      <span className="pl-tag pl-t-top">🏆 +{TOP_DAY} €</span>
                      {r.launch && !r.avis && !boostC(r.d) && <span className="pl-tag pl-t-x2">🚀 14,99 € ×2</span>}
                      {isBoost(r.d) && <span className="pl-tag pl-t-sat">🚀 Boost surprise : {boostX(r.d) > 1 ? `forfaits ×${boostX(r.d)} · ` : ''}{boostC(r.d) ? `14,99 € = ${BOOSTS[r.d].c} € · ` : ''}avis +{BOOSTS[r.d].g} € (budget {BOOSTS[r.d].budget} €{dd.boost ? `, reste ${eur(dd.boost.left)}` : ''})</span>}
                      {r.sat && <span className="pl-tag pl-t-sat">💰 {ENV_TOP} € + {ENV_TEAM} € (surprise)</span>}
                      {r.avis && <span className="pl-tag pl-t-avis">⭐ avis (surprise)</span>}
                      {r.phone && <span className="pl-tag pl-t-tel">📱 +{PHONE.v} €/tél.{r.d === PHONE.from ? ' · dévoilé ce jour' : ''}</span>}
                      {r.acc && <span className="pl-tag pl-t-acc">🎧 +{ACC.v} €/access.{r.d === ACC.from ? ' · dévoilé ce jour' : ''}</span>}
                      {SPECIAL[r.d] && <span className="pl-tag">✨ {SPECIAL[r.d]}</span>}
                    </div>
                  )}
                  {(past || today) && !r.closed && (
                    <div className="pl-real">Réel : <b>{dd.M} / {dd.obj}</b> {dd.unit}{dd.reached ? ' ✅' : ''}{dd.winners.length ? ` · 🏆 ${dd.winners.join(', ')}${dd.live ? ' (en cours)' : ''}` : ''}</div>
                  )}
                </div>
                <div className="pl-est">{r.closed ? '—' : `≈ ${Math.round(r.est)} €`}</div>
              </li>
            )
          })}
        </ul>
        <div className="pl-foot">
          <span>Prévu sur le mois (objectifs atteints) : <b>≈ {Math.round(total)} €</b> + téléphones {phoneBudget} € + accessoires {accBudget} € = <b>≈ {Math.round(total + extra)} €</b> / {ENVELOPE} €</span>
          <small>Estimation des lignes avec 50 % de 9,99 €, 20 % de 12,99 € / 19,99 € et 30 % de 14,99 €.</small>
        </div>
        <div className="rc-actions">
          <button className="ss-done" onClick={() => { const t = document.title; document.title = 'Planning-challenge-Noel-2026'; document.body.classList.add('xm-print-plan'); window.print(); setTimeout(() => { document.title = t; document.body.classList.remove('xm-print-plan') }, 500) }}>📄 Télécharger en PDF</button>
        </div>
      </div>
    </div>
  )
}

/* ---------- Récap / extraction du mois ---------- */
const n2 = v => (Math.round(v * 100) / 100).toFixed(2).replace('.', ',')
function Recap({ stats, todayNum, onClose }) {
  useEffect(() => {
    const k = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k); document.body.classList.add('xm-noscroll')
    return () => { window.removeEventListener('keydown', k); document.body.classList.remove('xm-noscroll') }
  }, [onClose])
  const sc = stats.scale
  const people = [...stats.ranking]
  const any = k => people.some(p => p[k] > 0)
  const cols = [
    { k: 'a', t: '9,99 €', n: true }, { k: 'b', t: '12,99 €', n: true }, { k: 'c', t: '14,99 €', n: true }, { k: 'd', t: '19,99 € smartphone', n: true },
    { k: 'lines', t: 'Lignes', n: true, strong: true },
    { k: 'lineGain', t: 'Gains lignes' },
    { k: 'topGain', t: '🏆 Meilleur vendeur', extra: p => p.topDays ? ` (${p.topDays} j)` : '' },
    ...(any('satGain') ? [{ k: 'satGain', t: 'Samedis' }] : []),
    ...(any('p') ? [{ k: 'p', t: 'Tél.', n: true }, { k: 'phoneGain', t: 'Gains tél.' }] : []),
    ...(any('x') ? [{ k: 'x', t: 'Access.', n: true }, { k: 'accGain', t: 'Gains access.' }] : []),
    ...(any('g') ? [{ k: 'g', t: 'Avis Google', n: true }] : []),
    ...(any('gb') ? [{ k: 'gb', t: 'Avis (boost)', n: true }] : []),
    ...(any('g') || any('gb') ? [{ k: 'avisGain', t: 'Gains avis' }] : []),
  ]
  const lastDay = todayNum || DAYS
  const dayList = Array.from({ length: lastDay }, (_, i) => i + 1).filter(d => stats.days[d].M > 0 || stats.days[d].obj > 0)
  const totals = Object.fromEntries(cols.map(c => [c.k, people.reduce((s, p) => s + p[c.k], 0)]))
  const download = () => {
    const rows = [['Vendeur', ...cols.map(c => c.t.replace('🏆 ', '')), 'Total brut (€)', `À verser (€)${sc < 1 ? ' après prorata' : ''}`]]
    for (const p of people) rows.push([p.name, ...cols.map(c => c.n ? p[c.k] : n2(p[c.k])), n2(p.raw), n2(p.gain)])
    rows.push(['TOTAL', ...cols.map(c => c.n ? totals[c.k] : n2(totals[c.k])), n2(stats.raw), n2(stats.paid)])
    rows.push([])
    rows.push(['Jour', 'Lignes', 'Objectif', 'Atteint', 'Valeur ligne 200/300 Go', 'Valeur ligne 350 Go', 'Meilleur(s) vendeur(s)', 'Gains du jour (€)'])
    for (const d of dayList) {
      const dd = stats.days[d]
      rows.push([`${DAY_LONG[dateOf(d).getDay()]} ${d} déc.${dd.avis ? ' (avis Google)' : ''}`, dd.M, dd.obj || '', dd.reached ? 'oui' : 'non', n2(dd.vab), n2(dd.vc), dd.winners.join(' / '), n2(dd.gain)])
    }
    rows.push([]); rows.push(['Détail par jour et par vendeur']); rows.push(['Jour', 'Vendeur', '9,99 €', '12,99 €', '14,99 €', '19,99 €', 'Tél.', 'Access.', 'Avis Google', 'Gains lignes', 'Bonus', 'Total brut'])
    for (const d of dayList) for (const r of Object.values(stats.days[d].rows)) {
      if (!(r.l || r.p || r.x || r.g)) continue
      rows.push([`${d} déc.`, r.name, r.a, r.b, r.c, r.d, r.p, r.x, r.g, n2(r.lineG), n2(r.bonusG), n2(r.lineG + r.bonusG)])
    }
    const csv = '﻿' + rows.map(r => r.map(v => { const t = String(v ?? ''); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t }).join(';')).join('\r\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.download = `challenge-noel-2026-recap-${lastDay}-dec.csv`
    document.body.appendChild(a); a.click(); a.remove()
  }
  return (
    <div className="rc-wrap" onClick={onClose}>
      <div className="rc" onClick={e => e.stopPropagation()} role="dialog" aria-label="Récap du mois">
        <div className="rc-head">
          <div><b>📋 Récap du mois</b><small>Arrêté au {todayNum ? `${todayNum} déc.` : '31 déc.'} · ce qu’il faut verser à chacun</small></div>
          <button className="ss-x" onClick={onClose} aria-label="Fermer">✕</button>
        </div>
        <div className="rc-kpis">
          <span><b>{stats.total}</b> / {GOAL}<small>lignes équipe</small></span>
          <span><b>{eur(stats.shown)}</b> / {ENVELOPE} €<small>enveloppe utilisée</small></span>
          <span><b>{sc < 1 ? `${Math.round(sc * 1000) / 10} %` : '100 %'}</b><small>{sc < 1 ? 'prorata appliqué' : 'pas de prorata'}</small></span>
        </div>
        <div className="rc-scroll">
          <table className="rc-t">
            <thead><tr><th>Vendeur</th><th className="rc-pay">À verser</th>{cols.map(c => <th key={c.k}>{c.t}</th>)}</tr></thead>
            <tbody>
              {people.map(p => (
                <tr key={p.name} className={p.raw > 0 ? '' : 'rc-zero'}>
                  <td className="rc-name">{p.name}</td>
                  <td className="rc-pay">{eur(p.gain)}</td>
                  {cols.map(c => <td key={c.k} className={c.strong ? 'rc-strong' : ''}>{c.n ? (p[c.k] || '·') : (p[c.k] ? `${eur(p[c.k] * sc)}${c.extra ? c.extra(p) : ''}` : '·')}</td>)}
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td className="rc-name">Total</td><td className="rc-pay">{eur(stats.paid)}</td>{cols.map(c => <td key={c.k}>{c.n ? totals[c.k] : eur(totals[c.k] * sc)}</td>)}</tr></tfoot>
          </table>
        </div>
        <div className="rc-sub">📅 Jour par jour</div>
        <div className="rc-scroll">
          <table className="rc-t rc-days">
            <thead><tr><th>Jour</th><th>Lignes</th><th>Objectif</th><th>Valeur ligne</th><th>🏆 Meilleur(s)</th><th>Gains</th></tr></thead>
            <tbody>
              {dayList.map(d => { const dd = stats.days[d]; return (
                <tr key={d} className={dd.M ? '' : 'rc-zero'}>
                  <td className="rc-name">{DAY_LONG[dateOf(d).getDay()].slice(0, 3)}. {d}</td>
                  <td className="rc-strong">{dd.M}{dd.avis ? ' ⭐' : ''}</td>
                  <td>{dd.obj ? `${dd.obj}${dd.reached ? ' ✅' : ''}` : 'fermé'}</td>
                  <td>{dd.avis ? `avis ${eur(AVIS.v)}` : `${eur(dd.vab)} · ${eur(dd.vc)}`}</td>
                  <td>{dd.winners.join(', ') || '·'}{dd.live && dd.winners.length ? ' (en cours)' : ''}</td>
                  <td>{eur(dd.gain * sc)}</td>
                </tr>) })}
            </tbody>
          </table>
        </div>
        <p className="rc-note">Les gains affichés sont les montants gagnés (2 €, 3 €, 6 €… par ligne), pas le prix du forfait. Total = gains des lignes + bonus (🏆 +{TOP_DAY} € au meilleur vendeur de chaque journée).</p>
        <div className="rc-actions">
          <button className="ss-done" onClick={download}>⬇️ Télécharger (Excel)</button>
          <button className="rc-print" onClick={() => window.print()}>🖨️ Imprimer</button>
        </div>
      </div>
    </div>
  )
}

/* ---------- Extraction détaillée (code admin) : qui a fait quoi, jour par jour ou global ---------- */
function Extraction({ stats, todayNum, onClose }) {
  useEffect(() => {
    const k = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k); document.body.classList.add('xm-noscroll')
    return () => { window.removeEventListener('keydown', k); document.body.classList.remove('xm-noscroll') }
  }, [onClose])
  const sc = stats.scale
  const lastDay = todayNum || DAYS
  const active = r => r.a || r.b || r.c || r.d || r.p || r.x || r.g || r.gb
  const dayList = Array.from({ length: lastDay }, (_, i) => i + 1).filter(d => Object.values(stats.days[d].rows).some(active))
  const [sel, setSel] = useState(todayNum && dayList.includes(todayNum) ? String(todayNum) : 'all')
  const dayLbl = d => `${DAY_LONG[dateOf(d).getDay()]} ${d} déc.`
  const fromDay = (d, r) => ({ day: d, name: r.name, a: r.a, b: r.b, c: r.c, d: r.d, l: r.l, p: r.p, x: r.x, g: (r.g || 0) + (r.gb || 0), top: r.topG > 0, gain: (r.lineG + r.bonusG) * sc })
  let rows
  if (sel === 'all') rows = stats.ranking.filter(p => p.lines || p.p || p.x || p.g || p.gb).map(p => ({ name: p.name, a: p.a, b: p.b, c: p.c, d: p.d, l: p.lines, p: p.p, x: p.x, g: (p.g || 0) + (p.gb || 0), topDays: p.topDays, gain: p.gain }))
  else if (sel === 'days') rows = dayList.flatMap(d => Object.values(stats.days[d].rows).filter(active).sort((x, y) => (y.l - x.l) || x.name.localeCompare(y.name)).map(r => fromDay(d, r)))
  else { const d = Number(sel); rows = Object.values(stats.days[d].rows).filter(active).sort((x, y) => (y.l - x.l) || (y.lineG + y.bonusG) - (x.lineG + x.bonusG) || x.name.localeCompare(y.name)).map(r => fromDay(d, r)) }
  const K = ['a', 'b', 'c', 'd', 'l', 'p', 'x', 'g']
  const tot = Object.fromEntries([...K, 'gain'].map(k => [k, rows.reduce((s, r) => s + (r[k] || 0), 0)]))
  const showDay = sel === 'days'
  const head = ['9,99 €', '12,99 €', '14,99 €', '19,99 € 📱', 'Lignes', 'Tél.', 'Access.', 'Avis']
  const download = () => {
    const out = [[sel === 'all' ? `Extraction globale · 1er au ${lastDay} déc.` : sel === 'days' ? `Extraction jour par jour · 1er au ${lastDay} déc.` : `Extraction du ${dayLbl(Number(sel))}`], []]
    out.push([...(showDay ? ['Jour'] : []), 'Vendeur', ...head.map(h => h.replace(' 📱', ' smartphone')), sel === 'all' ? 'Jours meilleur vendeur' : 'Meilleur vendeur', 'Gains (€)'])
    for (const r of rows) out.push([...(showDay ? [dayLbl(r.day)] : []), r.name, ...K.map(k => r[k] || 0), sel === 'all' ? (r.topDays || 0) : (r.top ? 'oui' : ''), n2(r.gain)])
    out.push([...(showDay ? [''] : []), 'TOTAL', ...K.map(k => tot[k]), '', n2(tot.gain)])
    const csv = '﻿' + out.map(r => r.map(v => { const t = String(v ?? ''); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t }).join(';')).join('\r\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.download = `challenge-noel-2026-${sel === 'all' ? 'global' : sel === 'days' ? 'jour-par-jour' : `${sel}-dec`}.csv`
    document.body.appendChild(a); a.click(); a.remove()
  }
  let prevDay = 0
  return (
    <div className="rc-wrap" onClick={onClose}>
      <div className="rc" onClick={e => e.stopPropagation()} role="dialog" aria-label="Extraction des ventes">
        <div className="rc-head">
          <div><b>📥 Extraction des ventes</b><small>🔒 Visible avec le code · qui a fait quoi</small></div>
          <button className="ss-x" onClick={onClose} aria-label="Fermer">✕</button>
        </div>
        <div className="ex-pick">
          <button className={sel === 'all' ? 'on' : ''} onClick={() => setSel('all')}>🌍 Global</button>
          <button className={sel === 'days' ? 'on' : ''} onClick={() => setSel('days')}>📅 Jour par jour</button>
          <select value={sel === 'all' || sel === 'days' ? '' : sel} onChange={e => e.target.value && setSel(e.target.value)}>
            <option value="">Choisir une journée…</option>
            {dayList.map(d => <option key={d} value={d}>{dayLbl(d)}{d === todayNum ? ' (aujourd’hui)' : ''}</option>)}
          </select>
        </div>
        <div className="rc-scroll">
          <table className="rc-t">
            <thead><tr>{showDay && <th>Jour</th>}<th>Vendeur</th>{head.map(h => <th key={h}>{h}</th>)}<th>🏆</th><th className="rc-pay">Gains</th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={12}>Aucune vente sur cette période</td></tr>}
              {rows.map((r, i) => { const first = showDay && r.day !== prevDay; prevDay = r.day; return (
                <tr key={`${r.day || 0}-${r.name}`} className={first && i ? 'ex-new' : ''}>
                  {showDay && <td className="ex-day">{first ? `${DAY_LONG[dateOf(r.day).getDay()].slice(0, 3)}. ${r.day}` : ''}</td>}
                  <td className="rc-name">{r.name}</td>
                  {K.map(k => <td key={k} className={k === 'l' ? 'rc-strong' : ''}>{r[k] || '·'}</td>)}
                  <td>{sel === 'all' ? (r.topDays ? `${r.topDays} j` : '·') : r.top ? '🏆' : '·'}</td>
                  <td className="rc-pay">{eur(r.gain)}</td>
                </tr>) })}
            </tbody>
            <tfoot><tr>{showDay && <td></td>}<td className="rc-name">Total</td>{K.map(k => <td key={k}>{tot[k]}</td>)}<td></td><td className="rc-pay">{eur(tot.gain)}</td></tr></tfoot>
          </table>
        </div>
        <p className="rc-note">Avis = avis Google (journées avis + journées boostées). Gains = lignes + bonus (🏆 meilleur vendeur, samedis, téléphones, accessoires, avis){sc < 1 ? ', prorata appliqué' : ''}.</p>
        <div className="rc-actions">
          <button className="ss-done" onClick={download}>⬇️ Extraire (Excel)</button>
        </div>
      </div>
    </div>
  )
}

/* ---------- Panneau latéral PC : saisie des forfaits par vendeur ---------- */
function SalesPanel({ stats, sales, isAdmin, todayNum, now, onChange }) {
  const defaultDay = todayNum || (now < Date.UTC(YEAR, MONTH, 1) ? 1 : DAYS)
  const [day, setDay] = useState(defaultDay)
  useEffect(() => { if (todayNum) setDay(todayNum) }, [todayNum])
  const dd = stats.days[day]
  const launch = isLaunch(day)
  // téléphones / accessoires : colonnes visibles seulement une fois la surprise dévoilée, sur les jours concernés
  const extras = EXTRAS.filter(e => e.on(day) && isUnlocked(e.reveal, now))
  const plans = plansOf(day, now)
  const cols = `repeat(${plans.length + extras.length},minmax(0,1fr)) 54px`
  const editable = (todayNum > 0 && day === todayNum) || (isAdmin && day <= (todayNum || DAYS))
  return (
    <aside className="sp">
      <div className="sp-head">
        <div className="sp-title">{editable ? '✏️ Saisie des ventes' : '📊 Ventes par vendeur'}</div>
        <div className="sp-day">
          <button onClick={() => setDay(d => Math.max(1, d - 1))} aria-label="Jour précédent">‹</button>
          <select value={day} onChange={e => setDay(Number(e.target.value))}>
            {Array.from({ length: DAYS }, (_, i) => i + 1).map(n => (
              <option key={n} value={n}>{DAY_LONG[dateOf(n).getDay()]} {n} déc.{n === todayNum ? ' (aujourd’hui)' : ''}</option>
            ))}
          </select>
          <button onClick={() => setDay(d => Math.min(DAYS, d + 1))} aria-label="Jour suivant">›</button>
        </div>
        <div className="sp-sum">
          <span>Jour : <b>{dd.M}</b> / {dd.obj || '—'}{dd.avis && plans.length ? ' avis ⭐' : ''}{dd.reached ? ' ✅' : ''}</span>
          <span>Mois : <b>{stats.total}</b> / {GOAL}</span>
          <span>Ligne : {eur(dd.vab)} · {eur(dd.vc)}{launch ? ' (×2)' : ''}</span>
          {dd.winners.length > 0 && <span>🏆 {dd.winners.join(', ')}</span>}
        </div>
      </div>
      <div className="sp-cols" style={{ gridTemplateColumns: cols }}>
        {[...plans, ...extras].map(p => <span key={p.k} className={`sp-plan sp-plan-${p.k}`}>{p.ico ? `${p.ico} ` : ''}{p.price}<small>{p.data}</small></span>)}
        <span>Mois</span>
      </div>
      <div className="sp-list">
        {TEAM.map(name => {
          const r = rowOf(sales, day, name)
          const p = stats.per[name]
          return (
            <div key={name} className={`sp-row ${r.a + r.b + r.c + r.d + r.g > 0 ? 'sp-row-on' : ''}`} style={{ gridTemplateColumns: cols }}>
              <span className="sp-name">{dd.winners.includes(name) ? '🏆 ' : ''}{name}</span>
              {[...plans, ...extras].map(pl => (
                <span key={pl.k} className={`sp-cell sp-plan-${pl.k}`}>
                  {editable && <button className="sp-btn" onClick={() => onChange(day, name, pl.k, -1)} disabled={!r[pl.k]} aria-label={`Retirer une ligne ${pl.price} à ${name}`}>−</button>}
                  <b>{r[pl.k]}</b>
                  {editable && <button className="sp-btn sp-plus" onClick={() => onChange(day, name, pl.k, 1)} aria-label={`Ajouter une ligne ${pl.price} à ${name}`}>+</button>}
                </span>
              ))}
              <span className="sp-month"><b>{p.lines}</b><small>{eur(p.gain)}</small></span>
            </div>
          )
        })}
      </div>
      <div className="sp-foot">6,99 € exclu · gains estimés en direct{stats.scale < 1 ? ' · prorata appliqué' : ''}</div>
    </aside>
  )
}

/* ---------- Scène 3D : la boîte arrive, s'ouvre, le smartphone sort avec l'objectif du jour ---------- */
function Unbox({ data, stats, onClose }) {
  const { n, fx, fy } = data
  const d = dateOf(n)
  const isSat = SATURDAYS.includes(n)
  const special = SPECIAL[n]
  const boost = boostOf(n)
  const dd = stats.days[n]
  const launch = isLaunch(n)
  const before = stats.days[n - 1] ? stats.days[n - 1].cumAfter : 0
  const tv = tierAt(before + 1)
  const vab = dd.L ? dd.vab : tv.ab * boostX(n)
  const vc = boostC(n) ? BOOSTS[n].c : dd.L ? dd.vc : tv.c * (launch ? 2 : 1) * boostX(n)
  const phoneDay = inPhone(n), accDay = inAcc(n)
  const avisDay = isAvis(n)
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
    <div className={`ub ub-${isSat ? 'sat' : themeOf(n)}`} onClick={() => canClose && onClose()}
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

      {/* Le smartphone qui sort de la boîte */}
      <div className="ub-phone" aria-hidden="true">
        <div className="ub-phone-body">
          <span className="ub-phone-island" />
          <div className="ub-phone-screen">
            <div className="ub-ps-status"><span>9:00</span><span>5G ▮▮▮</span></div>
            <div className="ub-ps-ico">{n === XMAS_DAY ? '🎅' : avisDay ? '⭐' : boost?.ico || emojiOf(n)}</div>
            {n === XMAS_DAY ? (
              <div className="ub-ps-big">Joyeux Noël</div>
            ) : (
              <>
                <div className="ub-ps-lbl">Objectif du jour</div>
                <div className="ub-ps-big">{dd.obj}<small> {dd.unit}</small></div>
                <div className="ub-ps-bar"><i style={{ width: `${dd.obj ? Math.min(100, (dd.M / dd.obj) * 100) : 0}%` }} /></div>
              </>
            )}
          </div>
          <span className="ub-phone-glare" />
        </div>
      </div>

      <div className="ub-text" onClick={e => e.stopPropagation()}>
        <div className="ub-date">{DAY_LONG[d.getDay()]} {n} décembre</div>
        {n === XMAS_DAY ? (
          <>
            <div className="ub-title">{XMAS_SURPRISE.title}</div>
            <div className="ub-msg">{XMAS_SURPRISE.msg}</div>
          </>
        ) : (
          <>
            {isSat ? <div className="ub-satbadge">💰 SAMEDI SURPRISE · {ENV_TOP + ENV_TEAM} €</div>
              : avisDay ? <div className="ub-satbadge ub-avisbadge">⭐ SURPRISE · CHALLENGE AVIS GOOGLE</div>
              : <div className="ub-title">{special || '🏆 Meilleur vendeur du jour'}</div>}
            {isBoost(n) && <div className="ub-surprise">🚀 <b>Journée surprise boostée !</b> {boostX(n) > 1 ? <><b>Tous les forfaits sont doublés ×{boostX(n)}</b> et chaque</> : boostC(n) ? <>La ligne <b>14,99 €</b> rapporte <b>{BOOSTS[n].c} €</b> et chaque</> : 'Chaque'} <b>avis Google</b> rapporte <b>{BOOSTS[n].g} €</b> en plus {boostX(n) > 1 || boostC(n) ? 'de tes forfaits' : 'du challenge en cours'}.</div>}
            {avisDay && <div className="ub-surprise">⭐ Aujourd’hui ce sont les <b>avis Google</b> qui comptent : <b>1 avis = {AVIS.v} €</b>, jusqu’à {AVIS.days[n]} € pour l’équipe. Et <b>tes forfaits comptent normalement</b> en plus des avis.</div>}
            <div className="ub-boost">{isSat ? `${ENV_TOP} € au meilleur vendeur du jour + ${ENV_TEAM} € partagés si l’objectif de ${dd.obj} lignes est atteint · en plus des +${TOP_DAY} €` : `+${TOP_DAY} € pour le meilleur vendeur de la journée`}</div>
            {phoneDay && <div className="ub-surprise">📱 SURPRISE : <b>+{PHONE.v} € par téléphone vendu</b> jusqu’au {PHONE.to} décembre{PHONE.refill && PHONE.refill[n] ? <> · <b>🔄 nouvelle enveloppe de {PHONE.refill[n]} €</b></> : ''} · reste {eur(stats.days[n].pLeft)} dans l’enveloppe</div>}
            {accDay && (ACC.extra && ACC.extra[n]
              ? <div className="ub-surprise">🎧 JOURNÉE BOOST ACCESSOIRES : <b>+{ACC.v} € par accessoire vendu avec plus de 8 € de marge</b> · reste {eur(stats.days[n].aLeft)} dans l’enveloppe</div>
              : <div className="ub-surprise">🎧 SURPRISE : <b>+{ACC.v} € par accessoire vendu</b> jusqu’au {ACC.to} décembre · reste {eur(stats.days[n].aLeft)} dans l’enveloppe</div>)}
            <div className="ub-info">
              <div><span>🎯 Objectif</span><b>{dd.M} / {dd.obj} {dd.unit}{dd.reached ? ' ✅' : ''}</b></div>
              {avisDay ? <>
                <div><span>⭐ Avis Google</span><b>{eur(AVIS.v)} l’avis</b></div>
                <div><span>💰 Reste aujourd’hui</span><b>{eur(dd.avisLeft)}</b></div>
              </> : <>
                <div><span>📶 Ligne 200 / 300 Go</span><b>{eur(vab)}{boostX(n) > 1 ? ' doublé 🚀' : ''}</b></div>
                <div><span>🌍 Ligne 350 Go Monde</span><b>{eur(vc)}{boostX(n) > 1 ? ' doublé 🚀' : boostC(n) ? ' 🚀 boost' : launch ? ' (×2)' : ''}</b></div>
                <div><span>📱 Ligne 19,99 € + smartphone</span><b>{eur(dd.L ? dd.vd : valD(tv) * boostX(n))}{boostX(n) > 1 ? ' doublé 🚀' : ''}</b></div>
              </>}
              <div><span>💶 Gagné aujourd’hui</span><b>{eur(dd.gain * stats.scale)}</b></div>
            </div>
            <div className="ub-mini">{stats.total} / {GOAL} lignes · enveloppe {eur(stats.shown)} / {ENVELOPE} €</div>
          </>
        )}
        <button className="ub-btn" onClick={onClose}>Fermer</button>
      </div>
      {canClose && <button className="ub-x" onClick={onClose} aria-label="Fermer">✕</button>}
    </div>
  )
}

/* Bonhomme de neige 3D (boules ombrées), prénom sur le ventre, animation selon `kind` */
function Snowman({ name, kind, c = 0, className = '', style, phone }) {
  const col = SM_COLORS[c % SM_COLORS.length]
  return (
    <div className={`sm sm-${kind} ${className}`} style={{ '--hat': col.hat, '--scarf': col.scarf, ...style }}>
      <div className="sm-fig">
        <span className="sm-shadow" />
        <span className="sm-arm sm-arm-l">{phone && kind !== 'duelB' && <i className="sm-phone"><b /></i>}</span>
        <span className="sm-arm sm-arm-r">{phone && kind === 'duelB' && <i className="sm-phone"><b /></i>}</span>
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
