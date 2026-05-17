import type { InitValues } from "./setup.ts"
import { getDefaultRuntime } from "./runtime.ts"
import type { CheckIn, NutritionLog } from "./types.ts"

const runtime = () => getDefaultRuntime()

export async function runInitialize(values: InitValues, force = false): Promise<string> {
  const result = await runtime().execute({ type: "initialize", values, force })
  return result.output
}

export async function runCheckin(checkin: CheckIn): Promise<string> {
  const result = await runtime().execute({ type: "checkin", checkin })
  return result.output
}

export async function runCheckinFromNote(note: string): Promise<string> {
  const result = await runtime().execute({ type: "checkin-note", note })
  return result.output
}

export async function generateTodayPlan(assumeGreen = false): Promise<string> {
  const result = await runtime().execute({ type: "today", assumeGreen })
  return result.output
}

export async function runWorkoutFromNote(note: string, dateIso = new Date().toISOString().slice(0, 10)): Promise<string> {
  const result = await runtime().execute({ type: "workout-note", note, dateIso })
  return result.output
}

export async function runNutritionLog(entry: NutritionLog): Promise<string> {
  const result = await runtime().execute({ type: "nutrition", entry })
  return result.output
}

export async function runStatus(): Promise<string> {
  const result = await runtime().execute({ type: "status" })
  return result.output
}

export async function runDoctor(): Promise<string> {
  const result = await runtime().execute({ type: "doctor" })
  return result.output
}

export async function runReviewWeek(applyUpdates: boolean): Promise<string> {
  const result = await runtime().execute({ type: "review-week", applyUpdates })
  return result.output
}

export async function runAsk(question: string, fullContext: boolean): Promise<string> {
  const result = await runtime().execute({ type: "ask", question, fullContext })
  return result.output
}

export async function runPlanNextWeek(apply: boolean): Promise<string> {
  const result = await runtime().execute({ type: "plan-next-week", apply })
  return result.output
}

export async function runExercisesSearch(query: string, category: string, muscle: string): Promise<string> {
  const result = await runtime().execute({ type: "exercises-search", query, category, muscle })
  return result.output
}

export async function loadFilePreview(target: "profile" | "goals" | "plan" | "rules" | "notes"): Promise<string> {
  const result = await runtime().execute({ type: "file-preview", target })
  return result.output
}
