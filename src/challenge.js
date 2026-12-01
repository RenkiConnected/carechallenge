// =====================================================================
//  Règles du Challenge de Noël 2026 — calculs purs (testables)
// =====================================================================
export const YEAR = 2026
export const MONTH = 11 // décembre
export const DAYS = 31
export const ENVELOPE = 2000
export const GOAL = 350
export const CLOSED_DAY = 25

export const TEAM = ['Adrien', 'Anthony', 'Bryan', 'Cindy', 'Damien', 'David', 'Florent', 'Gillou', 'Jeff',
  'Johan', 'Leo', 'Michael', 'Natasha', 'Quentin', 'Romain', 'Yannis', 'Yasmine']

// Forfaits éligibles (le 6,99 € est exclu). base = € par ligne avant multiplicateur de palier.
export const PLANS = [
  { k: 'a', price: '9,99 €', data: '200 Go', base: 1 },
  { k: 'b', price: '12,99 €', data: '300 Go', base: 1 },
  { k: 'c', price: '14,99 €', data: '350 Go Monde', base: 2 },
]

// Semaine de lancement : jusqu'au dimanche 6 décembre, le 14,99 € compte double (ligne + boosts).
export const LAUNCH_END = 6
export const isLaunch = d => d <= LAUNCH_END

// Paliers d'équipe : multiplicateur selon le n° de la ligne dans le mois (toute l'équipe confondue)
export const TIERS = [
  { from: 1, to: 100, x: 2 },
  { from: 101, to: 200, x: 4 },
  { from: 201, to: 300, x: 5 },
  { from: 301, to: Infinity, x: 6 },
]
export const multAt = k => (k <= 100 ? 2 : k <= 200 ? 4 : k <= 300 ? 5 : 6)

const dow = d => new Date(YEAR, MONTH, d).getDay()
export const isSaturday = d => dow(d) === 6
export const isSunday = d => dow(d) === 0

// Objectif d'équipe par jour : 22 j. de semaine × 11 + 4 samedis × 18 + 4 dimanches × 9 = 350
export const objectiveOf = d => (d === CLOSED_DAY ? 0 : isSaturday(d) ? 18 : isSunday(d) ? 9 : 11)

// Samedi : enveloppe cachée → 100 € au meilleur vendeur du jour + 50 € partagés si l'objectif du jour est atteint
export const ENV_TOP = 100
export const ENV_TEAM = 50

// Boost du jour (révélé à l'ouverture de la case)
//  line : +v € par ligne éligible · c : +v € par 14,99 € · top : +v € au meilleur vendeur du jour
//  reach : +v € à chaque vendeur qui atteint n lignes · team : +v € à chaque vendeur ayant vendu si objectif atteint
//  env : enveloppe surprise du samedi
export const BOOSTS = {
  1: { t: 'top', v: 10, ico: '🚀', name: 'Top départ', txt: 'Le meilleur vendeur du jour gagne +10 €' },
  2: { t: 'line', v: 1, ico: '⚡', name: 'Charge rapide', txt: '+1 € sur chaque ligne vendue aujourd’hui' },
  3: { t: 'c', v: 2, ico: '🌍', name: 'Roaming Monde', txt: '+2 € par forfait 14,99 € 350 Go Monde' },
  4: { t: 'reach', n: 3, v: 5, ico: '🎯', name: 'Triple SIM', txt: '3 lignes dans la journée = +5 €' },
  5: { t: 'env' },
  6: { t: 'c', v: 2, ico: '🌍', name: 'Dernier jour du ×2', txt: '+2 € par 14,99 € (doublé aujourd’hui encore)' },
  7: { t: 'team', v: 3, ico: '🤝', name: 'Réseau 5G', txt: 'Objectif d’équipe atteint = +3 € pour chaque vendeur' },
  8: { t: 'line', v: 1, ico: '⚡', name: 'Charge rapide', txt: '+1 € sur chaque ligne vendue aujourd’hui' },
  9: { t: 'top', v: 10, ico: '🏆', name: 'Meilleur signal', txt: 'Le meilleur vendeur du jour gagne +10 €' },
  10: { t: 'c', v: 2, ico: '🌍', name: 'Roaming Monde', txt: '+2 € par forfait 14,99 € 350 Go Monde' },
  11: { t: 'reach', n: 3, v: 5, ico: '🎯', name: 'Triple SIM', txt: '3 lignes dans la journée = +5 €' },
  12: { t: 'env' },
  13: { t: 'line', v: 1, ico: '⚡', name: 'Dimanche connecté', txt: '+1 € sur chaque ligne vendue aujourd’hui' },
  14: { t: 'team', v: 3, ico: '🤝', name: 'Réseau 5G', txt: 'Objectif d’équipe atteint = +3 € pour chaque vendeur' },
  15: { t: 'c', v: 2, ico: '🌍', name: 'Roaming Monde', txt: '+2 € par forfait 14,99 € 350 Go Monde' },
  16: { t: 'reach', n: 4, v: 6, ico: '📶', name: 'Quatre barres', txt: '4 lignes dans la journée = +6 €' },
  17: { t: 'top', v: 10, ico: '🏆', name: 'Meilleur signal', txt: 'Le meilleur vendeur du jour gagne +10 €' },
  18: { t: 'line', v: 1, ico: '⚡', name: 'Charge rapide', txt: '+1 € sur chaque ligne vendue aujourd’hui' },
  19: { t: 'env' },
  20: { t: 'c', v: 2, ico: '🌍', name: 'Roaming Monde', txt: '+2 € par forfait 14,99 € 350 Go Monde' },
  21: { t: 'team', v: 3, ico: '🤝', name: 'Réseau 5G', txt: 'Objectif d’équipe atteint = +3 € pour chaque vendeur' },
  22: { t: 'line', v: 1, ico: '⚡', name: 'Charge rapide', txt: '+1 € sur chaque ligne vendue aujourd’hui' },
  23: { t: 'top', v: 15, ico: '🏆', name: 'Sprint de Noël', txt: 'Le meilleur vendeur du jour gagne +15 €' },
  24: { t: 'reach', n: 3, v: 8, ico: '🎅', name: 'Réveillon', txt: '3 lignes dans la journée = +8 €' },
  26: { t: 'env' },
  27: { t: 'line', v: 1, ico: '⚡', name: 'Dimanche connecté', txt: '+1 € sur chaque ligne vendue aujourd’hui' },
  28: { t: 'c', v: 2, ico: '🌍', name: 'Roaming Monde', txt: '+2 € par forfait 14,99 € 350 Go Monde' },
  29: { t: 'team', v: 3, ico: '🤝', name: 'Réseau 5G', txt: 'Objectif d’équipe atteint = +3 € pour chaque vendeur' },
  30: { t: 'top', v: 10, ico: '🏆', name: 'Meilleur signal', txt: 'Le meilleur vendeur du jour gagne +10 €' },
  31: { t: 'line', v: 2, ico: '🥂', name: 'Réveillon', txt: '+2 € sur chaque ligne vendue aujourd’hui' },
}
export const ENV_BOOST = { ico: '💰', name: 'Enveloppe surprise', txt: `Enveloppe de ${ENV_TOP + ENV_TEAM} € : ${ENV_TOP} € au meilleur vendeur du jour + ${ENV_TEAM} € partagés si l’objectif du jour est atteint` }
export const boostOf = d => (BOOSTS[d]?.t === 'env' ? { ...BOOSTS[d], ...ENV_BOOST } : BOOSTS[d] || null)

// Une case s'ouvre le jour J à 9h00 heure de Paris (décembre = UTC+1 → 8h00 UTC)
export const unlockAt = d => Date.UTC(YEAR, MONTH, d, 8, 0, 0)
export const isUnlocked = (d, now = Date.now()) => now >= unlockAt(d)

const num = v => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0 }
export const rowOf = (sales, d, name) => {
  const r = sales?.[d]?.[name] || {}
  return { a: num(r.a), b: num(r.b), c: num(r.c) }
}

// Calcul complet du challenge à partir des ventes { [jour]: { [prénom]: { a, b, c } } }
export function compute(sales) {
  const per = Object.fromEntries(TEAM.map(n => [n, { name: n, a: 0, b: 0, c: 0, lines: 0, lineGain: 0, boostGain: 0, raw: 0, gain: 0 }]))
  const days = {}
  let cum = 0
  for (let d = 1; d <= DAYS; d++) {
    const rows = TEAM.map(name => { const r = rowOf(sales, d, name); return { name, ...r, l: r.a + r.b + r.c } })
    const L = rows.reduce((s, r) => s + r.l, 0)
    let M = 0
    for (let k = cum + 1; k <= cum + L; k++) M += multAt(k)
    const m = L ? M / L : multAt(cum + 1)
    const launch = isLaunch(d)
    const cx = launch ? 2 : 1
    const obj = objectiveOf(d)
    const reached = obj > 0 && L >= obj
    const b = BOOSTS[d]
    const maxL = Math.max(0, ...rows.map(r => r.l))
    const winners = maxL > 0 ? rows.filter(r => r.l === maxL) : []
    const sellers = rows.filter(r => r.l > 0)
    let dayGain = 0
    const dayRows = {}
    for (const r of rows) {
      const lineG = ((r.a + r.b) * 1 + r.c * 2 * cx) * m
      let boostG = 0
      if (b && r.l > 0) {
        if (b.t === 'line') boostG = (r.a + r.b) * b.v + r.c * b.v * cx
        else if (b.t === 'c') boostG = r.c * b.v * cx
        else if (b.t === 'top') boostG = winners.some(w => w.name === r.name) ? b.v / winners.length : 0
        else if (b.t === 'reach') boostG = r.l >= b.n ? b.v : 0
        else if (b.t === 'team') boostG = reached ? b.v : 0
        else if (b.t === 'env') {
          boostG = (winners.some(w => w.name === r.name) ? ENV_TOP / winners.length : 0) + (reached ? ENV_TEAM / sellers.length : 0)
        }
      }
      const p = per[r.name]
      p.a += r.a; p.b += r.b; p.c += r.c; p.lines += r.l
      p.lineGain += lineG; p.boostGain += boostG
      dayGain += lineG + boostG
      dayRows[r.name] = { ...r, lineG, boostG }
    }
    cum += L
    days[d] = { d, L, obj, reached, m, cumAfter: cum, gain: dayGain, rows: dayRows }
  }
  let raw = 0
  for (const p of Object.values(per)) { p.raw = p.lineGain + p.boostGain; raw += p.raw }
  const scale = raw > ENVELOPE ? ENVELOPE / raw : 1
  for (const p of Object.values(per)) p.gain = p.raw * scale
  const tier = TIERS.find(t => cum + 1 >= t.from && cum + 1 <= t.to)
  return {
    per, days, total: cum, raw, scale, paid: Math.min(raw, ENVELOPE),
    tier, nextMult: multAt(cum + 1),
    toNextTier: tier && Number.isFinite(tier.to) ? tier.to - cum : 0,
    ranking: Object.values(per).sort((x, y) => y.gain - x.gain || y.lines - x.lines || x.name.localeCompare(y.name)),
  }
}

export const eur = v => {
  const r = Math.round(v * 100) / 100
  return (Number.isInteger(r) ? String(r) : r.toFixed(2).replace('.', ',')) + ' €'
}
