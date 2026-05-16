import type { CheckIn, NutritionLog, ReadinessScore, WorkoutLog } from "./types.ts"

export function formatDailyLog(checkin: CheckIn, readiness: ReadinessScore): string {
  const soreness = checkin.soreness.length > 0 ? checkin.soreness.map((item) => `  - ${item.region}: ${item.level}/10`).join("\n") : "  - none reported"
  return `# Daily Log — ${checkin.date}

## Check-In

- **Weight:** ${checkin.weight_kg ?? "not logged"} kg
- **Sleep:** ${checkin.sleep_hours}h (quality: ${checkin.sleep_quality}/10)
- **Energy:** ${checkin.energy}/10
- **Stress:** ${checkin.stress}/10
- **Motivation:** ${checkin.motivation}/10
- **Available time:** ${checkin.available_time_min} min

## Soreness

${soreness}

## Pain

- **Flag:** ${checkin.pain_flag}
- **Description:** ${checkin.pain_description || "none"}

## Readiness

- **Status:** ${readiness.status.toUpperCase()} (${readiness.score}/100)
- **Reasons:** ${readiness.reasons.join(", ")}
- **Adjustments:** ${readiness.recommended_adjustments.join(", ") || "none"}

## Notes

${checkin.note || "—"}
`
}

export function formatWorkoutLog(workout: WorkoutLog): string {
  const lines: string[] = [`# Workout — ${workout.date}`, ""]
  if (workout.session_duration_min) lines.push(`**Duration:** ${workout.session_duration_min} min`)
  if (workout.overall_difficulty) lines.push(`**Overall difficulty:** ${workout.overall_difficulty}/10`)
  lines.push("")

  for (const exercise of workout.exercises) {
    if (exercise.skipped) {
      lines.push(`- ~~${exercise.name}~~ (skipped)`)
      continue
    }
    lines.push(`**${exercise.name}**`)
    exercise.sets.forEach((set, index) => {
      const parts: string[] = []
      if (set.reps !== undefined) parts.push(`${set.reps} reps`)
      if (set.load_kg !== undefined) parts.push(`@ ${set.load_kg} kg`)
      if (set.rpe !== undefined) parts.push(`RPE ${set.rpe}`)
      if (set.rir !== undefined) parts.push(`RIR ${set.rir}`)
      lines.push(`  - Set ${index + 1}: ${parts.join(" ") || set.note}`)
    })
    if (exercise.pain_during) lines.push(`  - ⚠ Pain: ${exercise.pain_during}/10`)
    if (exercise.form_note) lines.push(`  - Form: ${exercise.form_note}`)
    if (exercise.substitution_for) lines.push(`  - Sub for: ${exercise.substitution_for}`)
    lines.push("")
  }

  if (workout.missed_work) lines.push(`**Missed/skipped:** ${workout.missed_work}`)
  if (workout.raw_note) lines.push(`\n**Notes:** ${workout.raw_note}`)
  return lines.join("\n")
}

export function formatNutritionLog(nutrition: NutritionLog): string {
  const lines = [`# Nutrition — ${nutrition.date}`, ""]
  if (nutrition.calories !== undefined) lines.push(`- **Calories:** ${nutrition.calories} kcal`)
  if (nutrition.protein_g !== undefined) lines.push(`- **Protein:** ${nutrition.protein_g} g`)
  if (nutrition.carbs_g !== undefined) lines.push(`- **Carbs:** ${nutrition.carbs_g} g`)
  if (nutrition.fats_g !== undefined) lines.push(`- **Fats:** ${nutrition.fats_g} g`)
  if (nutrition.water_l !== undefined) lines.push(`- **Water:** ${nutrition.water_l} L`)
  if (nutrition.meals) lines.push(`- **Meals:** ${nutrition.meals}`)
  if (nutrition.adherence !== undefined) lines.push(`- **Adherence:** ${nutrition.adherence}/10`)
  if (nutrition.note) lines.push(`\n**Note:** ${nutrition.note}`)
  return lines.join("\n")
}
