import { exerciseHistoryPath, readJson, writeJson } from "./storage.ts"
import type { ExerciseHistoryEntry } from "./types.ts"

export async function loadHistory(): Promise<Record<string, ExerciseHistoryEntry[]>> {
  return readJson<Record<string, ExerciseHistoryEntry[]>>(exerciseHistoryPath(), {})
}

export async function recordExercise(input: {
  name: string
  setsCompleted: number
  repsAchieved: number[]
  loadKg: number
  rpe?: number
  repRangeTop: number
  logDate: string
}): Promise<ExerciseHistoryEntry> {
  const history = await loadHistory()
  const key = input.name.toLowerCase().trim()

  const allSetsHitTop = input.repsAchieved.length > 0 && input.repsAchieved.every((rep) => rep >= input.repRangeTop)
  const rpeOk = input.rpe === undefined || input.rpe <= 8.5

  let nextAction: ExerciseHistoryEntry["next_action"]
  let nextLoadKg: number
  let summary: string

  if (allSetsHitTop && rpeOk) {
    nextAction = "progress"
    const increment = input.loadKg >= 80 ? 5 : 2.5
    nextLoadKg = Math.round((input.loadKg + increment) * 10) / 10
    summary = `All ${input.setsCompleted} sets hit ${input.repRangeTop}+ reps at RPE ${input.rpe ?? "?"}. Increase to ${nextLoadKg} kg next session.`
  } else if (input.rpe !== undefined && input.rpe > 9.5) {
    nextAction = "regress"
    nextLoadKg = Math.round(input.loadKg * 0.9 * 10) / 10
    summary = `RPE ${input.rpe} too high. Reduce to ${nextLoadKg} kg next session and rebuild.`
  } else {
    nextAction = "repeat"
    nextLoadKg = input.loadKg
    summary = `Repeat ${input.loadKg} kg next session. ${JSON.stringify(input.repsAchieved)} reps this time.`
  }

  const entry: ExerciseHistoryEntry = {
    date: input.logDate,
    sets: input.setsCompleted,
    reps: input.repsAchieved,
    load_kg: input.loadKg,
    rpe: input.rpe,
    next_action: nextAction,
    next_load_kg: nextLoadKg,
    summary,
  }

  history[key] = [...(history[key] ?? []), entry]
  await writeJson(exerciseHistoryPath(), history)
  return entry
}

export async function getLastPerformance(name: string): Promise<ExerciseHistoryEntry | null> {
  const history = await loadHistory()
  const entries = history[name.toLowerCase().trim()] ?? []
  return entries.at(-1) ?? null
}
