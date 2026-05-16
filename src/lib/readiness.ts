import type { CheckIn, ReadinessScore, ReadinessStatus } from "./types.ts"

export function scoreReadiness(checkin: CheckIn): ReadinessScore {
  let score = 100
  const reasons: string[] = []
  const adjustments: string[] = []

  if (checkin.sleep_hours < 5) {
    score -= 40
    reasons.push(`very short sleep (${checkin.sleep_hours.toFixed(1)}h)`)
    adjustments.push("consider rest or very light movement only")
  } else if (checkin.sleep_hours < 6) {
    score -= 30
    reasons.push(`sleep below 6 hours (${checkin.sleep_hours.toFixed(1)}h)`)
    adjustments.push("reduce lower-body load 5–10%")
    adjustments.push("avoid PR attempts")
  } else if (checkin.sleep_hours < 7) {
    score -= 7
    reasons.push(`sleep slightly short (${checkin.sleep_hours.toFixed(1)}h)`)
  }

  if (checkin.sleep_quality <= 3) {
    score -= 30
    reasons.push(`poor sleep quality (${checkin.sleep_quality}/10)`)
    adjustments.push("avoid maximal-effort work")
  } else if (checkin.sleep_quality <= 5) {
    score -= 15
    reasons.push(`below-average sleep quality (${checkin.sleep_quality}/10)`)
  }

  if (checkin.energy <= 2) {
    score -= 35
    reasons.push(`very low energy (${checkin.energy}/10)`)
    adjustments.push("shorten session or rest")
  } else if (checkin.energy <= 4) {
    score -= 30
    reasons.push(`low energy (${checkin.energy}/10)`)
    adjustments.push("reduce session intensity")
  } else if (checkin.energy <= 6) {
    score -= 8
  }

  if (checkin.stress >= 9) {
    score -= 30
    reasons.push(`very high stress (${checkin.stress}/10)`)
    adjustments.push("prioritise stress-free movement; consider walk or mobility")
  } else if (checkin.stress >= 7) {
    score -= 30
    reasons.push(`high stress (${checkin.stress}/10)`)
    adjustments.push("keep intensity moderate")
  }

  let maxSoreness = checkin.max_soreness
  if (checkin.soreness.length > 0) {
    maxSoreness = Math.max(maxSoreness, ...checkin.soreness.map((item) => item.level))
  }

  if (maxSoreness >= 8) {
    score -= 35
    reasons.push(`severe soreness (${maxSoreness}/10)`)
    adjustments.push("avoid training sore muscle groups; use unaffected-area session or rest")
  } else if (maxSoreness >= 6) {
    score -= 30
    reasons.push(`high soreness (${maxSoreness}/10)`)
    adjustments.push("reduce volume for sore areas by 1–2 sets")
  } else if (maxSoreness >= 4) {
    score -= 15
    reasons.push(`moderate soreness (${maxSoreness}/10)`)
  }

  if (checkin.pain_flag) {
    score -= 40
    reasons.push(`active pain: ${checkin.pain_description || "not specified"}`)
    adjustments.push("avoid painful movements; substitute pain-free regressions")
    adjustments.push("if pain ≥ 4/10 during movement, stop and document")
  }

  if (checkin.motivation <= 2) {
    score -= 20
    reasons.push(`very low motivation (${checkin.motivation}/10)`)
    adjustments.push("shorten session; preserve the habit with minimum effective dose")
  } else if (checkin.motivation <= 4) {
    score -= 8
    reasons.push(`low motivation (${checkin.motivation}/10)`)
  }

  if (checkin.available_time_min < 20) {
    score -= 40
    reasons.push(`very limited time (${checkin.available_time_min} min)`)
    adjustments.push("use a 15–20 min express session or skip and redistribute")
  } else if (checkin.available_time_min < 35) {
    score -= 30
    reasons.push(`limited time (${checkin.available_time_min} min)`)
    adjustments.push("use compressed session template (30 min)")
  } else if (checkin.available_time_min < 45) {
    score -= 10
    reasons.push(`slightly limited time (${checkin.available_time_min} min)`)
  }

  score = Math.max(0, Math.min(100, score))

  let status: ReadinessStatus
  if (score >= 71) status = "green"
  else if (score >= 40) status = "yellow"
  else status = "red"

  if (reasons.length === 0) reasons.push("all systems nominal")
  if (adjustments.length === 0 && status === "green") {
    adjustments.push("execute plan as written; progress if criteria met")
  }

  return {
    date: checkin.date,
    status,
    score,
    reasons,
    recommended_adjustments: adjustments,
  }
}
