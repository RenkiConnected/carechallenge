import { useEffect, useRef, useState, useCallback } from 'react'
import { db, isConfigured, doc, setDoc, onSnapshot } from './firebase'

const APP_VERSION = 'v45 · Bareme 141-340 · 30 septembre'
// On écrit dans le document 'state' : c'est le chemin qui fonctionnait déjà (règles OK).
// On utilise des champs DÉDIÉS (lineCount/lineResetKey) pour ne pas toucher aux anciennes données.
const DOC_ID = 'state'
const OBJECTIVE = 140          // minimum à atteindre (les 140 premières lignes ne rapportent rien)
const MAX_LINES = 340          // maximum de lignes comptabilisées
const DEADLINE_LABEL = '30 septembre inclus'
const LS_KEY = 'lines_counter_v1'

// Paliers de gain PAR LIGNE, à partir de la 141ᵉ ligne.
const BRACKETS = [
  { lo: 141, hi: 160, rate: 1 },
  { lo: 161, hi: 180, rate: 2 },
  { lo: 181, hi: 200, rate: 3 },
  { lo: 201, hi: 220, rate: 4 },
  { lo: 221, hi: 240, rate: 5 },
  { lo: 241, hi: 260, rate: 6 },
  { lo: 261, hi: 280, rate: 7 },
  { lo: 281, hi: 300, rate: 8 },
  { lo: 301, hi: 320, rate: 9 },
  { lo: 321, hi: MAX_LINES, rate: 10 },   // jusqu'à la 340ᵉ (maximum)
]
// Valeur (€) de la n-ième ligne
export function lineRate(n) {
  if (n <= OBJECTIVE || n > MAX_LINES) return 0
  for (const b of BRACKETS) if (n >= b.lo && n <= b.hi) return b.rate
  return 0
}
// Total € pour un compteur donné (somme des valeurs de chaque ligne, plafonné à MAX_LINES)
export function totalEuros(count) {
  const c = Math.min(count, MAX_LINES)
  let t = 0
  for (const b of BRACKETS) {
    if (c >= b.lo) t += (Math.min(c, b.hi) - b.lo + 1) * b.rate
  }
  return t
}

const SCHOOL_EMOJIS = ['✏️', '📚', '🍎', '📐', '🖍️', '📔', '🎒', '⭐', '📝', '🧮']
const rid = () => Math.random().toString(36).slice(2)

export default function App() {
  // count = valeur AFFICHÉE (ne descend jamais sauf réinitialisation).
  const [count, setCount] = useState(() => {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}').count || 0 } catch { return 0 }
  })
  const [resetKey, setResetKey] = useState(() => {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}').resetKey || 'init' } catch { return 'init' }
  })
  const [online, setOnline] = useState(false)
  const [pops, setPops] = useState([])          // animations "+1" flottantes
  const [confirmReset, setConfirmReset] = useState(false)
  const [pressed, setPressed] = useState(false)
  const countRef = useRef(count)
  const resetKeyRef = useRef(resetKey)
  useEffect(() => { countRef.current = count }, [count])
  useEffect(() => { resetKeyRef.current = resetKey }, [resetKey])

  const persistLocal = useCallback((c, rk) => {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ count: c, resetKey: rk })) } catch { /* ignore */ }
  }, [])

  const [syncErr, setSyncErr] = useState(false)
  const [errCode, setErrCode] = useState('')
  const writeTimer = useRef(null)
  const retryTimer = useRef(null)
  const retryDelay = useRef(1000)
  // Écrit la valeur ACTUELLE du compteur sur le serveur. En cas d'échec (règles Firebase,
  // réseau…), on RÉESSAIE automatiquement : aucun clic n'est perdu, et dès que ça repasse,
  // la valeur locale (conservée sur l'appareil) est envoyée.
  const writeNow = useCallback(() => {
    if (!isConfigured || !db) return
    const ref = doc(db, 'challenge', DOC_ID)
    setDoc(ref, { lineCount: countRef.current, lineResetKey: resetKeyRef.current || 'init', lineUpdatedAt: Date.now() }, { merge: true })
      .then(() => {
        setSyncErr(false); setErrCode('')
        retryDelay.current = 1000
        if (retryTimer.current) { clearTimeout(retryTimer.current); retryTimer.current = null }
      })
      .catch(e => {
        setSyncErr(true); setErrCode(e?.code || e?.message || 'inconnue')
        // Nouvelle tentative, délai qui double jusqu'à 30 s.
        if (retryTimer.current) clearTimeout(retryTimer.current)
        retryTimer.current = setTimeout(() => { retryDelay.current = Math.min(retryDelay.current * 2, 30000); writeNow() }, retryDelay.current)
      })
  }, [])
  const scheduleWrite = useCallback(() => {
    if (writeTimer.current) clearTimeout(writeTimer.current)
    writeTimer.current = setTimeout(writeNow, 250)
  }, [writeNow])

  // Synchro temps réel : tout le monde voit le même compteur.
  useEffect(() => {
    if (!isConfigured || !db) return
    const ref = doc(db, 'challenge', DOC_ID)
    const unsub = onSnapshot(ref, snap => {
      setOnline(true)
      const d = snap.exists() ? snap.data() : null
      if (!d) { return } // doc pas encore créé → le premier clic le créera
      const serverCount = d.lineCount || 0
      const serverRK = d.lineResetKey || 'init'
      if (serverRK !== resetKeyRef.current) {
        // Réinitialisation faite ailleurs → on adopte la valeur serveur (peut redescendre à 0).
        setResetKey(serverRK); setCount(serverCount); persistLocal(serverCount, serverRK)
      } else if (serverCount > countRef.current) {
        // Le serveur a plus (les clics des autres) → on adopte.
        setCount(serverCount); persistLocal(serverCount, serverRK)
      } else if (countRef.current > serverCount) {
        // NOUS avons plus (nos clics pas encore écrits) → on POUSSE notre valeur.
        scheduleWrite()
      }
    }, () => { setOnline(false); setSyncErr(true) })
    return () => { unsub(); if (writeTimer.current) clearTimeout(writeTimer.current) }
  }, [persistLocal, scheduleWrite])

  // Sauvegarde forcée si on quitte/masque l'appli (mobile) avant l'écriture regroupée de 250 ms.
  useEffect(() => {
    const flush = () => { if (writeTimer.current) { clearTimeout(writeTimer.current); writeTimer.current = null; writeNow() } }
    const onVis = () => { if (document.hidden) flush() }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', flush)
    return () => { document.removeEventListener('visibilitychange', onVis); window.removeEventListener('pagehide', flush) }
  }, [writeNow])

  const spawnPop = useCallback(() => {
    const id = rid()
    const emoji = SCHOOL_EMOJIS[Math.floor(Math.random() * SCHOOL_EMOJIS.length)]
    const x = (Math.random() * 2 - 1) * 70 // décalage horizontal aléatoire
    const rot = (Math.random() * 2 - 1) * 30
    setPops(p => [...p, { id, emoji, x, rot }])
    setTimeout(() => setPops(p => p.filter(e => e.id !== id)), 1000)
  }, [])

  const addLine = useCallback(() => {
    // Optimiste : on incrémente tout de suite (fluide), puis on enregistre sur le serveur.
    setCount(c => { const n = Math.min(c + 1, MAX_LINES); countRef.current = n; persistLocal(n, resetKeyRef.current); return n })
    spawnPop()
    setPressed(true); setTimeout(() => setPressed(false), 130)
    if (navigator.vibrate) { try { navigator.vibrate(12) } catch { /* ignore */ } }
    scheduleWrite()
  }, [persistLocal, spawnPop, scheduleWrite])

  const doReset = useCallback(() => {
    const rk = rid()
    setResetKey(rk); setCount(0); countRef.current = 0; resetKeyRef.current = rk
    persistLocal(0, rk); setConfirmReset(false)
    if (isConfigured && db) {
      const ref = doc(db, 'challenge', DOC_ID)
      setDoc(ref, { lineCount: 0, lineResetKey: rk, lineUpdatedAt: Date.now() }, { merge: true }).catch(() => setSyncErr(true))
    }
  }, [persistLocal])

  const euros = totalEuros(count)
  const rateNow = lineRate(count)            // ce que vaut la dernière ligne posée
  const rateNext = lineRate(count + 1)       // ce que rapportera le prochain clic
  const pct = Math.min(100, Math.round((count / OBJECTIVE) * 100))
  const reachedObjective = count >= OBJECTIVE

  return (
    <div className="lc">
      {/* Confettis scolaires en fond */}
      <div className="lc-bg" aria-hidden="true">
        {'📚✏️🍎📐🖍️📔🎒⭐📝🧮📎🏫'.split('').map((e, i) => (
          <span key={i} className="lc-bg-item" style={{ left: `${(i * 8.3) % 100}%`, animationDelay: `${(i % 6) * 1.1}s`, animationDuration: `${9 + (i % 5) * 2}s` }}>{e}</span>
        ))}
      </div>

      <header className="lc-header">
        <div className="lc-badge">🏫 Back to School</div>
        <h1 className="lc-title">La Rentrée des Lignes</h1>
        <p className="lc-sub">Chacun clique — chaque ligne compte&nbsp;! ✏️</p>
        <div className="lc-deadline">🗓️ Jusqu'au <b>{DEADLINE_LABEL}</b> · minimum <b>{OBJECTIVE}</b> lignes · maximum <b>{MAX_LINES}</b></div>
      </header>

      <main className="lc-main">
        {/* Compteur principal */}
        <section className="lc-counter-card">
          <div className="lc-counter-label">Lignes cumulées</div>
          <div className={`lc-counter ${pressed ? 'lc-counter-bump' : ''}`}>{count}</div>

          <div className="lc-progress">
            <div className="lc-progress-track">
              <div className="lc-progress-fill" style={{ width: `${pct}%` }} />
              <div className="lc-progress-flag" style={{ left: `${pct}%` }}>{reachedObjective ? '🎉' : '🎯'}</div>
            </div>
            <div className="lc-progress-txt">
              {reachedObjective
                ? <>Objectif <b>{OBJECTIVE}</b> atteint&nbsp;! {count >= MAX_LINES ? <>Maximum de <b>{MAX_LINES}</b> lignes atteint 🏁</> : <>Chaque ligne rapporte maintenant 💰</>}</>
                : <>Objectif&nbsp;: <b>{count}/{OBJECTIVE}</b> lignes</>}
            </div>
          </div>
        </section>

        {/* Gains */}
        <section className="lc-money-card">
          <div className="lc-money-emoji">💰</div>
          <div className="lc-money-main">
            <div className="lc-money-num">{euros}€</div>
            <div className="lc-money-lbl">cumulés</div>
          </div>
          <div className="lc-rate">
            {reachedObjective
              ? <><span className="lc-rate-num">+{rateNow}€</span><span className="lc-rate-lbl">/ ligne actuelle</span></>
              : <><span className="lc-rate-num">+{rateNext || 2}€</span><span className="lc-rate-lbl">dès la 141ᵉ</span></>}
          </div>
        </section>

        {/* Le gros bouton */}
        <div className="lc-btn-wrap">
          {pops.map(p => (
            <span key={p.id} className="lc-pop" style={{ '--x': `${p.x}px`, '--r': `${p.rot}deg` }}>
              <span className="lc-pop-emoji">{p.emoji}</span><span className="lc-pop-plus">+1</span>
            </span>
          ))}
          <button className={`lc-btn ${pressed ? 'lc-btn-pressed' : ''} ${count >= MAX_LINES ? 'lc-btn-done' : ''}`}
            onClick={addLine} disabled={count >= MAX_LINES}
            aria-label="Ajouter une ligne">
            <span className="lc-btn-pencil">{count >= MAX_LINES ? '🏁' : '✏️'}</span>
            <span className="lc-btn-txt">{count >= MAX_LINES ? <>Maximum<br />atteint</> : <>Ajouter<br />une ligne</>}</span>
          </button>
        </div>

        {/* Barème */}
        <section className="lc-scale">
          <div className="lc-scale-title">📋 Le barème (par ligne, dès la 141ᵉ)</div>
          <div className="lc-scale-grid">
            {[['1 → 140', 'objectif'], ['141 → 160', '+1€'], ['161 → 180', '+2€'], ['181 → 200', '+3€'],
              ['201 → 220', '+4€'], ['221 → 240', '+5€'], ['241 → 260', '+6€'], ['261 → 280', '+7€'],
              ['281 → 300', '+8€'], ['301 → 320', '+9€'], ['321 → 340', '+10€']].map(([r, v], i) => {
              const active = (count >= OBJECTIVE + 1 && rateLabelActive(count, r))
              return (
                <div key={i} className={`lc-scale-row ${active ? 'lc-scale-active' : ''}`}>
                  <span className="lc-scale-range">{r}</span>
                  <span className="lc-scale-val">{v}</span>
                </div>
              )
            })}
          </div>
        </section>
      </main>

      <footer className="lc-footer">
        <button className="lc-reset" onClick={() => setConfirmReset(true)}>↺ Réinitialiser</button>
        <span className="lc-status">{!isConfigured ? '📴 Local (non partagé)' : syncErr ? `⚠️ ${errCode}` : online ? '🟢 Partagé en direct' : '🟡 Connexion…'}</span>
        <span className="lc-version">{APP_VERSION}</span>
      </footer>

      {confirmReset && (
        <div className="lc-modal" onClick={() => setConfirmReset(false)}>
          <div className="lc-modal-card" onClick={e => e.stopPropagation()}>
            <div className="lc-modal-emoji">🧽</div>
            <div className="lc-modal-title">Tout remettre à zéro ?</div>
            <div className="lc-modal-sub">Le compteur repartira à 0 <b>pour tout le monde</b>.</div>
            <div className="lc-modal-actions">
              <button className="lc-modal-cancel" onClick={() => setConfirmReset(false)}>Annuler</button>
              <button className="lc-modal-ok" onClick={doReset}>Oui, réinitialiser</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// Le palier "r" (ex "100 → 119") est-il celui où se trouve le compteur ?
function rateLabelActive(count, range) {
  const map = { '1 → 140': [1, 140], '141 → 160': [141, 160], '161 → 180': [161, 180], '181 → 200': [181, 200],
    '201 → 220': [201, 220], '221 → 240': [221, 240], '241 → 260': [241, 260], '261 → 280': [261, 280],
    '281 → 300': [281, 300], '301 → 320': [301, 320], '321 → 340': [321, 340] }
  const [lo, hi] = map[range] || [0, 0]
  return count >= lo && count <= hi
}
