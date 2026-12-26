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
  { k: 'd', price: '19,99 €', data: '250 Go + smartphone', base: 1 },
]
// Forfait avec smartphone : même rémunération que le 9,99 € / 12,99 €
export const valD = t => t.ab

// Semaine de lancement : jusqu'au dimanche 6 décembre, le 14,99 € vaut double.
export const LAUNCH_END = 6
export const isLaunch = d => d <= LAUNCH_END

// Barème en euros selon le nombre de lignes déjà faites par l'équipe dans le mois
//  ab = 9,99 € 200 Go et 12,99 € 300 Go · c = 14,99 € 350 Go Monde
export const TIERS = [
  { from: 1, to: 150, ab: 2, c: 3 },
  { from: 151, to: 250, ab: 3, c: 4 },
  { from: 251, to: 320, ab: 4, c: 5 },
  { from: 321, to: Infinity, ab: 5, c: 6 },
]
export const tierAt = k => TIERS.find(t => k >= t.from && k <= t.to) || TIERS[TIERS.length - 1]

const dow = d => new Date(YEAR, MONTH, d).getDay()
export const isSaturday = d => dow(d) === 6
export const isSunday = d => dow(d) === 0

// Objectif d'équipe par jour : 22 j. de semaine × 11 + 4 samedis × 18 + 4 dimanches × 9 = 350
export const objectiveOf = d => (d === CLOSED_DAY ? 0 : isSaturday(d) ? 18 : isSunday(d) ? 9 : 11)

// Meilleur vendeur du jour (affiché sur chaque paquet)
export const TOP_DAY = 10
// Samedi (surprise) : 50 € au meilleur vendeur + 25 € partagés si l'objectif du jour est atteint
export const ENV_TOP = 50
export const ENV_TEAM = 25
// Surprises (dévoilées seulement à l'ouverture de la case)
// téléphones : 5 € par téléphone. Enveloppe 150 € du 18 au 20, enveloppe de 50 € le 21, puis NOUVELLE enveloppe de 100 € du 22 au 24 inclus
export const PHONE = { from: 18, to: 24, v: 5, budget: 150, refill: { 21: 50, 22: 100 } }
// accessoires : +1 € par accessoire. 26 déc. = journée boost accessoires (accessoires avec plus de 8 € de marge), enveloppe 50 € ;
// puis du 28 au 31 déc., enveloppe de 50 €
export const ACC = { from: 28, to: 31, v: 1, budget: 50, extra: { 26: 50 } }
export const inPhone = d => d >= PHONE.from && d <= PHONE.to && d !== CLOSED_DAY
export const inAcc = d => (d >= ACC.from && d <= ACC.to) || !!(ACC.extra && ACC.extra[d])
// Surprise « Challenge Avis Google » : ces jours-là les avis rapportent en plus des forfaits (qui comptent normalement).
// Le budget « forfaits » de la journée passe sur les avis : 1 avis = 1 €, jusqu'à épuisement du budget du jour.
// Jamais un samedi, un dimanche ni le 24. Cumulable avec téléphones / accessoires.
// Budget non consommé : il reste dans l'enveloppe et profite aux forfaits / téléphones / accessoires.
// 10 déc. : journée avis remplacée par un boost forfaits ×2 + avis 1 € (voir BOOSTS)
export const AVIS = { v: 1, days: { 16: 35, 22: 45, 30: 60 } }
export const isAvis = d => !!AVIS.days[d]
// Départage à lignes égales (ne change pas les gains) : d'abord le plus de 19,99 €, puis le plus de 14,99 € ; 9,99 € et 12,99 € comptent pareil
export const PTS = { a: 0, b: 0, c: 1, d: 10000 }
// Journées surprise boostées (financées par le budget non consommé des jours précédents) :
// c = gain d'une ligne 14,99 € ce jour-là, g = gain par avis Google (en plus des forfaits), budget = plafond du surcoût.
// 4 déc. : non consommé du 1er au 3 déc. = 135,60 € prévus - 78 € réels ≈ 57 €.
// 6 déc. (dimanche) : avis Google +1 € en plus du challenge en cours (pas de boost 14,99 €) ;
//   budget = non consommé du 1er au 4 déc. = 180,80 € prévus - 119 € réels ≈ 61 €.
// 10 déc. : tous les forfaits doublés (x: 2) + avis Google 1 € ;
//   budget = non consommé du 1er au 9 déc. = 468,10 € prévus - 310 € réels ≈ 158 €.
export const BOOSTS = { 4: { c: 10, g: 1, budget: 57 }, 6: { g: 1, budget: 61 }, 10: { x: 2, g: 1, budget: 158 } }
export const boostX = d => (BOOSTS[d] && BOOSTS[d].x) || 1
export const boostC = d => !!BOOSTS[d] && BOOSTS[d].c != null
export const isBoost = d => !!BOOSTS[d]

export const boostOf = d => {
  if (d === CLOSED_DAY) return null
  if (isSaturday(d)) return { t: 'env', ico: '💰', name: 'Samedi surprise', txt: `Enveloppe de ${ENV_TOP + ENV_TEAM} € : ${ENV_TOP} € au meilleur vendeur du jour + ${ENV_TEAM} € partagés si l’objectif du jour est atteint` }
  return { t: 'top', ico: '🏆', name: 'Meilleur vendeur du jour', txt: `+${TOP_DAY} € pour le meilleur vendeur de la journée` }
}

// Une case s'ouvre le jour J à 9h00 heure de Paris (décembre = UTC+1 → 8h00 UTC)
export const unlockAt = d => Date.UTC(YEAR, MONTH, d, 8, 0, 0)
export const isUnlocked = (d, now = Date.now()) => now >= unlockAt(d)

const num = v => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0 }
export const rowOf = (sales, d, name) => {
  const r = sales?.[d]?.[name] || {}
  return { a: num(r.a), b: num(r.b), c: num(r.c), p: num(r.p), x: num(r.x), g: num(r.g), d: num(r.d), t: num(r.t) }
}

// Calcul complet du challenge à partir des ventes { [jour]: { [prénom]: { a, b, c, p, x } } }
// liveDay : journée en cours → la prime du meilleur vendeur est comptée en direct et change de main si quelqu'un passe devant
// Classement = performance : 1) nombre de lignes (+ avis), 2) à égalité, valeur des forfaits
// (14,99 > 19,99 smartphone > 12,99 > 9,99). Les gains/bonus ne comptent PAS pour la place.
// Ex æquo (mêmes lignes ET même valeur de forfaits) possibles uniquement sur le podium.
const sameScore = (x, y) => x.lines + x.g === y.lines + y.g && x.amt === y.amt && x.p === y.p && x.x === y.x
function rankPlaces(list) {
  list.forEach((p, i) => { const prev = list[i - 1]; p.place = prev && prev.place <= 3 && sameScore(p, prev) ? prev.place : i + 1 })
  return list
}

export function compute(sales, liveDay = 0) {
  const per = Object.fromEntries(TEAM.map(n => [n, { name: n, a: 0, b: 0, c: 0, p: 0, x: 0, g: 0, gb: 0, d: 0, lines: 0, lineGain: 0, bonusGain: 0, topGain: 0, topDays: 0, satGain: 0, phoneGain: 0, accGain: 0, avisGain: 0, amt: 0, raw: 0, gain: 0 }]))
  const days = {}
  let cum = 0
  // PALIER RÉTROACTIF : toutes les lignes du mois (même les anciennes) sont payées au palier atteint par l'équipe
  // (ex. 151 lignes et plus → 3 € / 4 € la ligne pour TOUT le mois). Que des montants ronds, arrondis à l'euro supérieur.
  let allL = 0
  for (let d = 1; d <= DAYS; d++) for (const name of TEAM) { const r = rowOf(sales, d, name); allL += r.a + r.b + r.c + r.d }
  const T = tierAt(Math.max(1, allL))
  const up = v => Math.ceil(v - 1e-9)
  let phoneLeft = PHONE.budget, accLeft = ACC.budget
  for (let d = 1; d <= DAYS; d++) {
    const avis = isAvis(d)
    // jour « Avis Google » : les forfaits comptent NORMALEMENT (gains, cumul, paliers, classement) EN PLUS des avis.
    // Le meilleur vendeur du jour se fait aux avis.
    const rows = TEAM.map(name => { const r = rowOf(sales, d, name); return avis ? { name, ...r, gb: 0, l: r.a + r.b + r.c + r.d, m: r.g } : { name, ...r, g: 0, gb: BOOSTS[d] ? r.g : 0, l: r.a + r.b + r.c + r.d, m: r.a + r.b + r.c + r.d } })
    const L = rows.reduce((s, r) => s + r.l, 0)
    // valeur d'une ligne = palier atteint par l'équipe (rétroactif sur tout le mois)
    const vab0 = T.ab
    const vcBase = T.c * (isLaunch(d) ? 2 : 1)
    // journée boostée : surcoût (14,99 € porté à c € + avis à g €) plafonné au budget du boost, au prorata
    const bo = BOOSTS[d]
    const C = rows.reduce((s, r) => s + r.c, 0), GB = bo ? rows.reduce((s, r) => s + (r.gb || 0), 0) : 0
    const AB = rows.reduce((s, r) => s + r.a + r.b, 0), D = rows.reduce((s, r) => s + r.d, 0)
    const vdBase = valD(T)
    const mx = bo && bo.x ? bo.x - 1 : 0 // forfaits multipliés : surcoût = (x-1) × valeur normale des lignes
    const boostCost = bo ? (bo.c != null ? C * Math.max(0, bo.c - vcBase) : 0) + mx * (AB * vab0 + C * vcBase + D * vdBase) + GB * bo.g : 0
    const bf = bo && boostCost > bo.budget ? bo.budget / boostCost : 1
    const vc = bo && bo.c != null ? vcBase + Math.max(0, bo.c - vcBase) * bf : vcBase * (1 + mx * bf)
    const vab = vab0 * (1 + mx * bf)
    const gbRate = bo ? bo.g * bf : 0
    const vd = vdBase * (1 + mx * bf)
    const G = avis ? rows.reduce((s, r) => s + r.g, 0) : 0
    const M = avis ? G : L
    const obj = avis ? AVIS.days[d] : objectiveOf(d)
    const reached = obj > 0 && M >= obj
    // score du meilleur vendeur : lignes ; les journées avis = lignes + avis (les forfaits comptent aussi ces jours-là)
    const sc = r => avis ? r.l + r.g : r.m
    const maxL = Math.max(0, ...rows.map(sc))
    // meilleur vendeur : le plus de lignes (ou d'avis) ; à nombre égal, le montant global des forfaits départage
    // (9,99 < 12,99 < 19,99 smartphone < 14,99). Partage seulement en cas d'ex æquo parfait (lignes + montant), 3 personnes maximum.
    // départage à lignes égales : nombre de 19,99 € d'abord, puis nombre de 14,99 € (9,99 = 12,99)
    const amt = r => r.a * PTS.a + r.b * PTS.b + r.c * PTS.c + r.d * PTS.d
    const top = rows.filter(r => sc(r) === maxL)
    const maxA = Math.max(0, ...top.map(amt))
    // encore à égalité : le plus de téléphones, puis le plus d'accessoires. Partage seulement si TOUT est identique.
    const topA = top.filter(r => amt(r) === maxA)
    const maxP = Math.max(0, ...topA.map(r => r.p || 0))
    const topP = topA.filter(r => (r.p || 0) === maxP)
    const maxX = Math.max(0, ...topP.map(r => r.x || 0))
    const winners = maxL > 0 && d !== CLOSED_DAY
      ? topP.filter(r => (r.x || 0) === maxX).sort((x, y) => (x.t || Infinity) - (y.t || Infinity) || TEAM.indexOf(x.name) - TEAM.indexOf(y.name)).slice(0, 3)
      : []
    const sellers = rows.filter(r => r.m > 0)
    const gRate = G ? Math.min(G * AVIS.v, AVIS.days[d]) / G : 0
    // téléphones / accessoires : jusqu'à épuisement de l'enveloppe (partage au prorata si elle se vide ce jour-là)
    if (PHONE.refill && PHONE.refill[d] != null) phoneLeft = PHONE.refill[d]
    const P = inPhone(d) ? rows.reduce((s, r) => s + r.p, 0) : 0
    if (ACC.extra && ACC.extra[d] != null) accLeft = ACC.extra[d]
    if (d === ACC.from) accLeft = ACC.budget
    const X = inAcc(d) ? rows.reduce((s, r) => s + r.x, 0) : 0
    const pRate = P ? Math.min(P * PHONE.v, phoneLeft) / P : 0
    const xRate = X ? Math.min(X * ACC.v, accLeft) / X : 0
    phoneLeft -= P * pRate; accLeft -= X * xRate
    const sat = isSaturday(d)
    let dayGain = 0
    const dayRows = {}
    for (const r of rows) {
      const lineG = up((r.a + r.b) * vab + r.c * vc + r.d * vd)
      const live = d === liveDay
      const isWin = winners.some(w => w.name === r.name)
      const topG = isWin ? Math.ceil(TOP_DAY / winners.length) : 0
      const satG = sat && r.m > 0 ? (isWin ? Math.ceil(ENV_TOP / winners.length) : 0) + (reached ? Math.ceil(ENV_TEAM / sellers.length) : 0) : 0
      const phoneG = inPhone(d) ? up(r.p * pRate) : 0
      const accG = inAcc(d) ? up(r.x * xRate) : 0
      const avisG = up(r.g * gRate + (r.gb || 0) * gbRate)
      const bonusG = topG + satG + phoneG + accG + avisG
      const pp = per[r.name]
      pp.a += r.a; pp.b += r.b; pp.c += r.c; pp.d += r.d; pp.p += r.p; pp.x += r.x; pp.g += r.g; pp.gb += r.gb || 0; pp.lines += r.l; pp.amt += amt(r)
      pp.lineGain += lineG; pp.bonusGain += bonusG
      pp.topGain += topG; pp.topDays += isWin ? 1 : 0; pp.satGain += satG; pp.phoneGain += phoneG; pp.accGain += accG; pp.avisGain += avisG
      dayGain += lineG + bonusG
      dayRows[r.name] = { ...r, lineG, bonusG, topG, satG, phoneG, accG, avisG }
    }
    cum += L
    days[d] = { d, live: d === liveDay, avis, G, M, unit: avis ? 'avis' : 'lignes', avisLeft: avis ? AVIS.days[d] - G * gRate : 0, boost: bo ? { ...bo, left: bo.budget - boostCost * bf, GB } : null, pLeft: phoneLeft, aLeft: accLeft, L, obj, reached, vab, vc, vd, P, X, cumAfter: cum, gain: dayGain, rows: dayRows, winners: winners.map(w => w.name) }
  }
  let raw = 0
  for (const p of Object.values(per)) { p.raw = p.lineGain + p.bonusGain; raw += p.raw }
  const cap = ENVELOPE + 100
  const scale = raw > cap ? cap / raw : 1
  for (const p of Object.values(per)) p.gain = up(p.raw * scale)
  const tier = tierAt(cum + 1)
  return {
    per, days, total: cum, raw, scale, paid: Math.min(raw, cap), shown: Math.min(raw, ENVELOPE),
    tier, toNextTier: Number.isFinite(tier.to) ? tier.to - cum : 0,
    phoneLeft, accLeft,
    ranking: rankPlaces(Object.values(per).sort((x, y) => (y.lines + y.g) - (x.lines + x.g) || y.amt - x.amt || y.p - x.p || y.x - x.x || Math.round(y.gain * 100) - Math.round(x.gain * 100) || x.name.localeCompare(y.name))),
  }
}

export const eur = v => {
  const r = Math.round(v * 100) / 100
  return (Number.isInteger(r) ? String(r) : r.toFixed(2).replace('.', ',')) + ' €'
}
