/**
 * CALCUL DES PRIMES — RÉTROACTIF + COMBINÉ (forfaits + pronostics)
 */
export const DEFAULT_SETTINGS = {
  tier1Rate: 10,
  tier2Rate: 12,
  tier3Rate: 15,
  topScorerRate: 20,
  tier1Threshold: 40,
  tier2Threshold: 50,
  phaseEnded: false,
  minForTier3: 3,
}

export const PRONO_BONUS = 20
// Un ballon dont le pronostic a été validé par le Manager vaut 20€ (au lieu du taux palier)
export const VALIDATED_BALL_VALUE = 20

// Détection ROBUSTE du module "Phase de Poules" (groupe) : par réglage phase OU par nom,
// pour que les bonus de pronos (France–Irak, Sénégal, Norvège) comptent bien dans le groupe
// même si l'ancienne donnée a perdu settings.phase.
export function isGroupModule(m) {
  if (!m) return false
  if (m.settings?.phase === 'poules') return true
  const nm = (m.name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  return /poule/.test(nm)
}

// Ballons GAGNANTS d'un pronostic, calculés DIRECTEMENT depuis le résultat du match + la prédiction
// + le nombre de ballons RÉELS de la personne. C'est la source de vérité unique (plus de
// désynchronisation possible avec un champ stocké). Conditions : le match a été validé au moins une
// fois (validatedRound>0), le résultat est saisi, et la prédiction correspond exactement.
export function pronoWinBalls(person, mod) {
  // GAGNANT = pronostic validé « won » par le manager — EXACTEMENT ce qu'affiche la carte du prono.
  // On compte les lignes ACTUELLES : ajouter/retirer une ligne à un gagnant se répercute tout de
  // suite (+/−25€). Plus aucun écart possible entre la carte (« BON PRONOSTIC +125€ ») et le total.
  if (!person) return 0
  if (person.pronoStatus === 'won') return person.pronos || 0
  // Filet de sécurité : si le statut n'a pas été enregistré mais que le match est validé et que la
  // prédiction correspond au résultat, on compte quand même les lignes gagnantes.
  if ((mod?.validatedRound || 0) > 0) {
    const R = mod.result || {}
    if (R.france !== '' && R.france != null && R.ireland !== '' && R.ireland != null
      && person.franceScore !== '' && person.franceScore != null && person.irelandScore !== '' && person.irelandScore != null
      && Number(person.franceScore) === Number(R.france) && Number(person.irelandScore) === Number(R.ireland)) {
      return person.pronos || 0
    }
  }
  return 0
}

// Taux par ballon "normal" d'un joueur (palier courant, ou top buteur)
// Journée SPÉCIALE : le 06/07/2026 uniquement, une liste de profils voit chaque ballon de forfait
// passer à 20€ (quel que soit le palier). Actif seulement ce jour-là ; revient à la normale ensuite.
export const SPECIAL_20_DAY = '2026-07-06'
export const SPECIAL_20_RATE = 20
export const SPECIAL_20_NAMES = ['adrien', 'antho', 'romain', 'cindy', 'sam', 'johan', 'damien', 'gillou']
function todayKeyLocal() {
  const d = new Date(); const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
export function hasSpecial20Today(player) {
  if (todayKeyLocal() !== SPECIAL_20_DAY) return false
  const nm = (player?.name || '').trim().toLowerCase()
  return SPECIAL_20_NAMES.includes(nm)
}

function ballRateFor(player, players, totalGoals, s) {
  // Journée spéciale 20€/ballon pour certains profils (06/07/2026 uniquement).
  if (hasSpecial20Today(player)) return SPECIAL_20_RATE
  // Seuil de déclenchement du bonus top buteur = objectif de la partie (défaut: tier2Threshold)
  const objective = s.objective ?? s.tier2Threshold
  // TOP BUTEUR : dès que le total collectif dépasse l'objectif (ex. >50 partie 1, >100 partie 2)
  // OU si forcé, le meilleur buteur UNIQUE a TOUS ses ballons à 20€ (rétroactif).
  if (s.phaseEnded || totalGoals > objective) {
    const maxG = Math.max(...players.map(p => p.goals || 0), 0)
    const tops = players.filter(p => (p.goals || 0) === maxG && maxG > 0)
    if (tops.length === 1 && (player.goals || 0) === maxG) return s.topScorerRate
  }
  if (totalGoals > s.tier2Threshold)       return (player.goals >= (s.minForTier3 || 3)) ? s.tier3Rate : s.tier2Rate
  if (totalGoals > s.tier1Threshold)       return s.tier2Rate
  return s.tier1Rate
}

/** Gains forfaits PURS d'un joueur (sans bonus pronostic) — RÉTROACTIF au taux actuel */
export function getPlayerEarnings(player, players, totalGoals, settings = DEFAULT_SETTINGS) {
  const s = { ...DEFAULT_SETTINGS, ...settings }
  if (!player.goals || player.goals === 0) return 0
  return round2(player.goals * ballRateFor(player, players, totalGoals, s))
}

/**
 * Gains TOTAUX = forfaits au taux normal (TOUS les buts) + bonus pronostic PAR-DESSUS.
 * Un ballon dont le pronostic est validé rapporte donc : taux du palier + bonus du match
 * (25€ pour France–Irak, 20€ pour les autres). Le bonus s'AJOUTE, il ne remplace pas le taux.
 * total = buts × taux + (ballons validés présents) × bonus_du_match
 */
export function getPlayerTotalEarnings(player, players, totalGoals, settings = DEFAULT_SETTINGS) {
  // Modèle propre : un module FORFAITS ne rapporte QUE les forfaits (ballons × taux). Les pronostics
  // sont comptés séparément (getPronoEarnings), à 25€/ligne (Irak) ou 20€ (autres). Plus aucun
  // mélange forfaits + pronos → les totaux ne se contredisent plus.
  return getPlayerEarnings(player, players, totalGoals, settings)
}

/** Gains pronostic d'un joueur */
export function getPronoEarnings(player, mod) {
  // Gains d'un pronostic = lignes GAGNANTES (dérivées du résultat) × tarif du match (25€ Irak, 20€ autres).
  const perLine = mod?.settings?.pronoBonus || PRONO_BONUS
  return round2(pronoWinBalls(player, mod) * perLine)
}

// ─── ÉLIMINATION DIRECTE : bonus QUOTIDIEN ─────────────────────────────────
// Règle d'une journée : le 1er à atteindre 3 ballons gagne bonusFirst3 (50€).
// Puis les bonus2Count (4) suivants à atteindre ≥2 ballons gagnent bonus2 (30€) chacun.
// Si PERSONNE n'atteint 3 ballons → aucun bonus ce jour-là.
// L'ordre est donné par reach3At / reach2At (timestamps posés à l'atteinte du 3e / 2e ballon).
// Gagnant du TRIPLÉ (50€ « 1er à 3 ») la veille. L'historique ne contient que les jours PASSÉS
// (le jour en cours n'y est pas encore), donc « la veille » = le dernier jour enregistré.
export function previousTripleWinnerId(mod) {
  const hist = mod?.elimHistory || {}
  const FIRST3 = mod?.settings?.bonusFirst3 ?? 50
  const days = Object.keys(hist).sort()
  if (!days.length) return null
  const last = hist[days[days.length - 1]] || {}
  const w = Object.entries(last).find(([, amt]) => amt >= FIRST3)
  return w ? w[0] : null
}

export function computeElimDailyBonus(people, settings = {}, bannedTripleId = null) {
  const FIRST3 = settings.bonusFirst3 ?? 50
  const B2 = settings.bonus2 ?? 30
  const N2 = settings.bonus2Count ?? 4
  const earnings = {}
  const banned = bannedTripleId != null ? String(bannedTripleId) : null
  const reached3 = (people || []).filter(p => (p.goals || 0) >= 3)
    .sort((a, b) => (a.reach3At || 9e15) - (b.reach3At || 9e15))
  // Le TRIPLÉ (50€) va au PREMIER à atteindre 3 ballons QUI N'A PAS gagné le triplé la veille.
  // Le gagnant de la veille ne peut prétendre qu'au doublé : s'il atteint 3, il est traité comme un
  // doublé (éligible aux 30€ ci-dessous), et le triplé passe à la personne suivante éligible.
  const tripleWinner = reached3.find(p => String(p.id) !== banned)
  if (tripleWinner) earnings[String(tripleWinner.id)] = FIRST3
  // DOUBLÉ (30€) : les premiers (par reach2At) à ≥2 ballons, hors gagnant du triplé DU JOUR.
  const others = (people || [])
    .filter(p => (!tripleWinner || String(p.id) !== String(tripleWinner.id)) && (p.goals || 0) >= 2)
    .sort((a, b) => (a.reach2At || 9e15) - (b.reach2At || 9e15))
    .slice(0, N2)
  others.forEach(p => { earnings[String(p.id)] = B2 })
  return earnings
}

// Total cumulé d'un module Élimination directe = somme des journées figées (elimHistory)
// + le bonus LIVE du jour en cours (calculé sur les ballons actuels).
export function elimTotalsById(mod) {
  const totals = {}
  const add = (id, amt) => { totals[String(id)] = (totals[String(id)] || 0) + amt }
  const hist = mod.elimHistory || {}
  Object.values(hist).forEach(day => Object.entries(day || {}).forEach(([id, amt]) => add(id, amt)))
  return totals
}

/**
 * Bonus pronostic GLOBAL par joueur (toutes les parties "pronostic" confondues).
 * Retourne un objet { [id]: montant }. Sert à ajouter le bonus au gain total
 * affiché partout (1ère Partie, fiche joueur, Manager).
 */
export function getPronoBonusMap(modules, coaches) {
  const map = {}
  ;(modules || []).forEach(m => {
    if (m.type === 'pronostic') {
      const val = m.settings?.pronoBonus || PRONO_BONUS
      ;(m.players || []).forEach(p => {
        map[p.id] = (map[p.id] || 0) + (p.validatedPronos || 0) * val
      })
      if (m.coachData) Object.entries(m.coachData).forEach(([id, d]) => {
        map[id] = (map[id] || 0) + (d?.validatedPronos || 0) * val
      })
    }
  })
  // Les coaches stockent validatedPronos sur leur propre objet (global) pour le prono historique
  ;(coaches || []).forEach(c => {
    if (c.validatedPronos) map[c.id] = (map[c.id] || 0) + (c.validatedPronos || 0) * PRONO_BONUS
  })
  return map
}

/**
 * EARNINGS COMBINÉES : forfaits de TOUS les modules + pronostics de TOUS les modules
 * Utilisé par le classement global
 */
export function buildCombinedRanking(modules, coaches) {
  const map = new Map()
  const ensure = (p) => {
    const key = String(p.id)
    if (!map.has(key)) map.set(key, {
      id: p.id ?? key, name: p.name, color: p.color, isCoach: p.isCoach, role: p.role,
      totalGoals: 0, totalPronoWins: 0, totalEarnings: 0, forfaitEarnings: 0, pronoEarningsTotal: 0, moduleDetails: [],
    })
    const e = map.get(key)
    if (p.name) { e.name = p.name; e.color = p.color }
    return e
  }

  coaches.forEach(c => ensure({ ...c, isCoach: true }))

  modules.forEach(mod => {
    if (mod.type === 'bracket') return // le Tableau ne rapporte pas d'euros

    // ── PRONOSTIC : chaque ligne GAGNANTE paie le tarif du match (25€ Irak, 20€ autres), UNE fois.
    if (mod.type === 'pronostic') {
      const perLine = mod.settings?.pronoBonus || PRONO_BONUS
      const people = [
        ...(mod.players || []),
        ...coaches.map(c => mod.coachData ? { ...c, ...(mod.coachData[c.id] || {}) } : c),
      ]
      people.forEach(p => {
        const entry = ensure(p)
        const wins = pronoWinBalls(p, mod)
        const gain = round2(wins * perLine)
        entry.totalPronoWins += wins
        entry.pronoEarningsTotal += gain
        entry.totalEarnings += gain
        if (wins > 0 || (p.pronos || 0) > 0)
          entry.moduleDetails.push({ type: 'prono', name: mod.name, wins, pronos: p.pronos || 0, earnings: gain })
      })
      return
    }

    // ── FORFAITS / ÉLIMINATION ──
    const moduleCoaches = coaches.map(c => ({ ...c, goals: mod.coachData?.[c.id]?.goals || 0, reach2At: mod.coachData?.[c.id]?.reach2At, reach3At: mod.coachData?.[c.id]?.reach3At, extraSlots: mod.coachData?.[c.id]?.extraSlots || 0 }))
    const allPeople = [...(mod.players || []), ...moduleCoaches]

    // Élimination directe (bonus quotidien + ajustement manager)
    if (mod.settings?.dailyBonus) {
      const histTotals = elimTotalsById(mod)
      const liveToday = computeElimDailyBonus(allPeople, mod.settings, previousTripleWinnerId(mod))
      const adjust = mod.elimAdjust || {}
      const ids = new Set([...Object.keys(histTotals), ...Object.keys(liveToday), ...Object.keys(adjust), ...allPeople.map(p => String(p.id))])
      ids.forEach(key => {
        const person = allPeople.find(p => String(p.id) === key) || { id: key }
        const entry = ensure(person)
        const gain = (histTotals[key] || 0) + (liveToday[key] || 0) + (adjust[key] || 0)
        entry.totalEarnings += gain
        entry.pronoEarningsTotal += gain
        if (gain !== 0) entry.moduleDetails.push({ type: 'elim', name: mod.name, goals: person.goals || 0, earnings: gain })
      })
      return
    }

    // Forfaits classiques : gain = ballons × taux (PUR, sans mélange avec les pronos)
    const totalGoals = allPeople.reduce((s, p) => s + (p.goals || 0), 0)
    const s = { ...DEFAULT_SETTINGS, ...mod.settings }
    allPeople.forEach(p => {
      const entry = ensure(p)
      const earn = getPlayerEarnings(p, allPeople, totalGoals, s)
      entry.totalGoals += (p.goals || 0)
      entry.forfaitEarnings += earn
      entry.totalEarnings += earn
      if ((p.goals || 0) > 0) entry.moduleDetails.push({ type: 'forfait', name: mod.name, goals: p.goals || 0, earnings: earn })
    })
  })

  return [...map.values()]
    .sort((a, b) => b.totalEarnings - a.totalEarnings || b.totalGoals - a.totalGoals)
}

function round2(n) { return Math.round(n * 100) / 100 }

export function getCurrentTier(totalGoals, settings = DEFAULT_SETTINGS) {
  const { tier1Threshold, tier2Threshold } = { ...DEFAULT_SETTINGS, ...settings }
  if (totalGoals > tier2Threshold) return 3
  if (totalGoals > tier1Threshold) return 2
  return 1
}
export function getTierRate(totalGoals, settings = DEFAULT_SETTINGS) {
  const { tier1Rate, tier2Rate, tier3Rate, tier1Threshold, tier2Threshold } = { ...DEFAULT_SETTINGS, ...settings }
  if (totalGoals > tier2Threshold) return tier3Rate
  if (totalGoals > tier1Threshold) return tier2Rate
  return tier1Rate
}
export function isTopScorer(player, players, settings = DEFAULT_SETTINGS) {
  const s = { ...DEFAULT_SETTINGS, ...settings }
  if (!player.goals) return false
  const objective = s.objective ?? s.tier2Threshold
  const total = players.reduce((a, p) => a + (p.goals || 0), 0)
  if (!(s.phaseEnded || total > objective)) return false
  const maxG = Math.max(...players.map(p => p.goals||0), 0)
  return player.goals === maxG && players.filter(p => (p.goals||0) === maxG).length === 1
}
export function hasHatTrick(player) { return (player.goals||0) >= 3 }
