import path from "node:path"

import { chat, loadPrompt } from "./ai.ts"
import { formatDailyLog, formatNutritionLog, formatWorkoutLog } from "./format.ts"
import { recordExercise } from "./progression.ts"
import { scoreReadiness } from "./readiness.ts"
import {
  appendJsonl,
  bodyweightJsonlPath,
  buildContext,
  currentPlanPath,
  dailyCheckinsJsonlPath,
  dailyLogPath,
  ensureExercisesSeeded,
  exercisesPath,
  forgeDir,
  isInitialized,
  nutritionLogPath,
  profilePath,
  coachRulesPath,
  goalsPath,
  settingsPath,
  todayStatePath,
  readinessPath,
  weeklyReviewPath,
  workoutsJsonlPath,
  workoutLogPath,
  writeJson,
  writeMarkdown,
  readJson,
  readJsonl,
  readMarkdown,
  loadExercises,
} from "./storage.ts"
import { initializeProfile, type InitValues } from "./setup.ts"
import { getTrendSummary } from "./trends.ts"
import type {
  BodyWeightEntry,
  CheckIn,
  ExerciseLibraryEntry,
  ExerciseLog,
  ExerciseSet,
  NutritionLog,
  ParsedCheckInInput,
  WorkoutLog,
} from "./types.ts"

export async function runInitialize(values: InitValues, force = false): Promise<string> {
  if ((await isInitialized()) && !force) {
    return "Forge is already initialized.\nUse --force to rewrite your profile."
  }
  await initializeProfile(values)
  return [
    "Forge initialized.",
    `Created: ${profilePath()}`,
    `Created: ${goalsPath()}`,
    `Created: ${currentPlanPath()}`,
    `Created: ${coachRulesPath()}`,
    `Created: ${settingsPath()}`,
    "",
    "Next: forge checkin",
  ].join("\n")
}

export async function runCheckin(checkin: CheckIn): Promise<string> {
  if (!(await isInitialized())) throw new Error("Run forge init first.")

  const readiness = scoreReadiness(checkin)
  if (checkin.weight_kg !== undefined) {
    const weightEntry: BodyWeightEntry = {
      date: checkin.date,
      weight_kg: checkin.weight_kg,
      time_of_day: "morning",
    }
    await appendJsonl(bodyweightJsonlPath(), weightEntry)
  }

  await appendJsonl(dailyCheckinsJsonlPath(), checkin)
  await writeJson(readinessPath(), readiness)
  await writeJson(todayStatePath(), {
    date: checkin.date,
    readiness_status: readiness.status,
    readiness_score: readiness.score,
    available_time_min: checkin.available_time_min,
    pain_flag: checkin.pain_flag,
    weight_kg: checkin.weight_kg,
  })

  const markdown = formatDailyLog(checkin, readiness)
  await writeMarkdown(dailyLogPath(checkin.date), markdown)

  let commentary = ""
  try {
    commentary = await chat({
      system: `${await loadPrompt("system")}\n\n${await loadPrompt("daily-checkin")}`,
      user: `Readiness score:\n${JSON.stringify(readiness, null, 2)}\n\nCheck-in data:\n${JSON.stringify(checkin, null, 2)}`,
    })
  } catch (error) {
    commentary = `AI commentary unavailable: ${String(error)}`
  }

  return [
    `Status: ${readiness.status.toUpperCase()} (${readiness.score}/100)`,
    `Reasons: ${readiness.reasons.join(", ")}`,
    "",
    "Recommended adjustments:",
    ...readiness.recommended_adjustments.map((item) => `- ${item}`),
    "",
    "Coach:",
    commentary,
    "",
    `Logged to ${dailyLogPath(checkin.date)}`,
  ].join("\n")
}

export async function runCheckinFromNote(note: string): Promise<string> {
  const today = new Date().toISOString().slice(0, 10)
  const parsed = await parseCheckinNote(note)
  const soreness = parsed.soreness ?? []
  const checkin: CheckIn = {
    date: today,
    weight_kg: parsed.weight_kg,
    sleep_hours: parsed.sleep_hours,
    sleep_quality: parsed.sleep_quality,
    energy: parsed.energy,
    stress: parsed.stress,
    soreness,
    max_soreness: soreness.length > 0 ? Math.max(...soreness.map((item) => item.level)) : 0,
    pain_flag: parsed.pain_flag,
    pain_description: parsed.pain_description,
    motivation: parsed.motivation,
    available_time_min: parsed.available_time_min,
    schedule_constraints: "",
    steps_yesterday: parsed.steps_yesterday,
    nutrition_adherence: parsed.nutrition_adherence,
    note: parsed.note || note,
  }
  return runCheckin(checkin)
}

export async function generateTodayPlan(assumeGreen = false): Promise<string> {
  if (!(await isInitialized())) throw new Error("Run forge init first.")

  const readiness = await readJson<Record<string, unknown> | null>(readinessPath(), null)
  const todayState = await readJson<Record<string, unknown> | null>(todayStatePath(), null)
  if (!readiness && !assumeGreen) throw new Error("No check-in found for today. Run forge checkin first.")

  const context = await buildContext({
    includeProfile: true,
    includeGoals: true,
    includePlan: true,
    includeRules: true,
    includeNotes: true,
    includeToday: true,
    includeReadiness: true,
    lastNCheckins: 5,
    lastNWorkouts: 5,
  })

  return chat({
    system: `${await loadPrompt("system")}\n\n${await loadPrompt("today")}`,
    user: `Generate today's adapted workout.\n\nContext:\n${context}\n\n${readiness ? `Today's readiness: ${JSON.stringify(readiness)}` : "No check-in today — assume green readiness."}\n${todayState ? `Today's state: ${JSON.stringify(todayState)}` : ""}`,
    maxTokens: 1024,
  })
}

export async function runWorkoutFromNote(note: string, dateIso = new Date().toISOString().slice(0, 10)): Promise<string> {
  if (!(await isInitialized())) throw new Error("Run forge init first.")
  const workout = await parseWorkoutNote(note, dateIso)
  await appendJsonl(workoutsJsonlPath(), workout)
  const markdown = formatWorkoutLog(workout)
  await writeMarkdown(workoutLogPath(workout.date), markdown)

  const progressionNotes: string[] = []
  for (const exercise of workout.exercises) {
    if (exercise.skipped || exercise.sets.length === 0) continue
    const loads = exercise.sets.map((set) => set.load_kg).filter((value): value is number => value !== undefined)
    const reps = exercise.sets.map((set) => set.reps).filter((value): value is number => value !== undefined)
    const rpes = exercise.sets.map((set) => set.rpe).filter((value): value is number => value !== undefined)
    if (loads.length === 0 || reps.length === 0) continue
    const result = await recordExercise({
      name: exercise.name,
      setsCompleted: exercise.sets.length,
      repsAchieved: reps,
      loadKg: Math.max(...loads),
      rpe: rpes.length > 0 ? rpes.reduce((a, b) => a + b, 0) / rpes.length : undefined,
      repRangeTop: Math.max(...reps),
      logDate: workout.date,
    })
    progressionNotes.push(`- ${exercise.name}: ${result.summary}`)
  }

  let feedback = ""
  try {
    const plan = await readMarkdown(currentPlanPath())
    feedback = await chat({
      system: await loadPrompt("system"),
      user: `Based on this workout log, identify:\n1. Any exercises where progression should happen next session.\n2. Any exercises where load should be repeated or regressed.\n3. Any pain or form concerns to carry forward.\n4. One sentence of honest feedback on the session.\n\nWorkout:\n${markdown}\n\nCurrent plan:\n${plan.slice(0, 2000)}\n\nKeep response under 150 words.`,
    })
  } catch (error) {
    feedback = `AI feedback unavailable: ${String(error)}`
  }

  return [
    markdown,
    "",
    progressionNotes.length > 0 ? "Progression Tracking:" : "",
    ...progressionNotes,
    "",
    "Coach Feedback:",
    feedback,
    "",
    `Saved to ${workoutLogPath(workout.date)}`,
  ]
    .filter(Boolean)
    .join("\n")
}

export async function runNutritionLog(entry: NutritionLog): Promise<string> {
  if (!(await isInitialized())) throw new Error("Run forge init first.")
  const markdown = formatNutritionLog(entry)
  await writeMarkdown(nutritionLogPath(entry.date), markdown)
  return `${markdown}\n\nSaved to ${nutritionLogPath(entry.date)}`
}

export async function runStatus(): Promise<string> {
  if (!(await isInitialized())) return "Forge not initialized. Run forge init."
  const today = new Date().toISOString().slice(0, 10)
  const readiness = await readJson<Record<string, unknown> | null>(readinessPath(), null)
  const todayState = await readJson<Record<string, unknown> | null>(todayStatePath(), null)
  const completion = await weeklyCompletion(today)
  const weightTrend = await getTrendSummary()

  const lines = [`Date: ${today}`]
  if (readiness?.date === today) {
    lines.push(`Readiness: ${String(readiness.status).toUpperCase()} (${readiness.score}/100)`)
    const reasons = Array.isArray(readiness.reasons) ? readiness.reasons.join(", ") : ""
    if (reasons) lines.push(`Reasons: ${reasons}`)
  } else {
    lines.push("Readiness: No check-in today — run forge checkin")
  }

  if (todayState?.date === today) lines.push(`Available time: ${todayState.available_time_min} min`)
  lines.push(`This week: ${completion}`)
  lines.push(`Weight trend: ${weightTrend}`)
  if (todayState?.pain_flag) lines.push("Pain flag: Active — see daily log")
  lines.push(`Next step: ${todayState?.date === today ? "forge today" : "forge checkin -> forge today"}`)
  return lines.join("\n")
}

export async function runDoctor(): Promise<string> {
  const checks: Array<{ name: string; passed: boolean; note: string }> = []
  const push = (name: string, passed: boolean, note = "") => checks.push({ name, passed, note })

  const settings = await readJson<Record<string, unknown>>(settingsPath(), {})
  push("settings.json exists", Object.keys(settings).length > 0, "Run forge init")
  push("Forge initialized", Boolean(settings.initialized), "Run forge init")
  push("OpenAI API key set", Boolean(process.env.OPENAI_API_KEY), "Set OPENAI_API_KEY in .env")
  push("memory/profile.md exists", await fileExists(profilePath()), "Run forge init")
  push("memory/goals.md exists", await fileExists(goalsPath()), "Run forge init")
  push("memory/current-plan.md exists", await fileExists(currentPlanPath()), "Run forge init")
  push("memory/coach-rules.md exists", await fileExists(coachRulesPath()), "Run forge init")

  for (const dir of ["logs/daily", "logs/workouts", "logs/nutrition", "reviews", "state"]) {
    push(`${dir}/ directory exists`, await fileExists(path.join(forgeDir(), dir)), `mkdir -p ${dir}`)
  }

  const lines = checks.map((check) => `${check.passed ? "✓" : "✗"} ${check.name}${check.passed ? "" : ` — ${check.note}`}`)
  const failed = checks.filter((check) => !check.passed).length
  if (failed === 0) lines.push("\nAll checks passed.")
  else lines.push(`\n${failed} issue(s) found.`)
  return lines.join("\n")
}

export async function runReviewWeek(applyUpdates: boolean): Promise<string> {
  if (!(await isInitialized())) throw new Error("Run forge init first.")
  const today = new Date()
  const isoWeek = `${today.getFullYear()}-W${isoWeekNumber(today)}`
  const context = await buildContext({
    includeProfile: true,
    includeGoals: true,
    includePlan: true,
    includeRules: true,
    includeNotes: true,
    includeToday: false,
    includeReadiness: false,
    lastNCheckins: 7,
    lastNWorkouts: 7,
  })

  const nutritionLogs = await collectNutritionLogs(7)
  const reviewText = await chat({
    system: `${await loadPrompt("system")}\n\n${await loadPrompt("weekly-review")}`,
    user: `Run the weekly review for ${isoWeek}.\n\nContext:\n${context}\n\n${nutritionLogs ? `Nutrition logs:\n${nutritionLogs}` : "No nutrition logs this week."}\n\nToday is ${today.toISOString().slice(0, 10)}.\n\nProduce the full weekly review following the format in your instructions.`,
    maxTokens: 2048,
    temperature: 0.3,
    thinking: true,
  })

  const reviewMarkdown = `# Weekly Review — ${isoWeek}\n\n*Generated: ${today.toISOString().slice(0, 10)}*\n\n${reviewText}`
  await writeMarkdown(weeklyReviewPath(isoWeek), reviewMarkdown)

  if (applyUpdates) {
    const currentPlan = await readMarkdown(currentPlanPath())
    const updatedPlan = await chat({
      system: await loadPrompt("system"),
      user: `Based on this weekly review, produce an updated version of the current training plan.\nMake only the changes described in the review's "Plan Changes" and "Next Week Schedule" sections.\nKeep everything else the same.\nOutput ONLY the full updated plan markdown, no explanation.\n\nWeekly review:\n${reviewText}\n\nCurrent plan:\n${currentPlan}`,
      maxTokens: 2048,
      temperature: 0.3,
      thinking: true,
    })
    await writeMarkdown(currentPlanPath(), `${updatedPlan}\n\n---\n\n*Updated after weekly review ${isoWeek} on ${today.toISOString().slice(0, 10)}*\n`)
  }

  return `${reviewText}\n\nSaved to ${weeklyReviewPath(isoWeek)}${applyUpdates ? "\nPlan updated." : ""}`
}

export async function runAsk(question: string, fullContext: boolean): Promise<string> {
  if (!(await isInitialized())) throw new Error("Run forge init first.")
  const context = await buildContext({
    includeProfile: true,
    includeGoals: true,
    includePlan: fullContext,
    includeRules: fullContext,
    includeNotes: true,
    includeToday: true,
    includeReadiness: true,
    lastNCheckins: fullContext ? 7 : 3,
    lastNWorkouts: fullContext ? 7 : 3,
  })
  return chat({
    system: await loadPrompt("system"),
    user: `Context:\n${context}\n\nQuestion: ${question}`,
  })
}

export async function runPlanNextWeek(apply: boolean): Promise<string> {
  if (!(await isInitialized())) throw new Error("Run forge init first.")
  const context = await buildContext({
    includeProfile: true,
    includeGoals: true,
    includePlan: true,
    includeRules: true,
    includeNotes: true,
    includeToday: false,
    includeReadiness: false,
    lastNCheckins: 7,
    lastNWorkouts: 7,
  })
  const schedule = await chat({
    system: await loadPrompt("system"),
    user: `Generate a concrete training schedule for NEXT WEEK based on the context below.

Output format:
## Next Week Schedule

| Day       | Session        | Notes |
|-----------|----------------|-------|
| Monday    | ...            | ...   |
| Tuesday   | ...            | ...   |
...

Then list:
- Any changes from the current week's plan and why.
- Key performance targets for the week (which exercises to push, which to maintain).
- One behavioural focus for the week.

Context:
${context}

Be specific. Reference the current plan's day templates.`,
    maxTokens: 1024,
    temperature: 0.3,
    thinking: true,
  })

  if (apply) {
    const current = await readMarkdown(currentPlanPath())
    await writeMarkdown(currentPlanPath(), `${current}\n\n---\n\n## AI-Generated Next Week Schedule\n\n${schedule}\n`)
  }
  return `${schedule}${apply ? "\n\nAppended to current-plan.md" : ""}`
}

export async function runExercisesSearch(query: string, category: string, muscle: string): Promise<string> {
  await ensureExercisesSeeded()
  const exercises = await loadExercises()
  const filtered = exercises.filter((exercise) => matchesExercise(exercise, query, category, muscle))
  if (filtered.length === 0) return "No exercises found matching your search."
  return filtered
    .map(
      (exercise) =>
        `${exercise.name}\n  Category: ${exercise.category}\n  Primary muscles: ${exercise.primary_muscles.join(", ")}\n  Equipment: ${exercise.equipment.join(", ") || "bodyweight"}\n  Substitutions: ${exercise.substitutions.slice(0, 3).join(", ")}`,
    )
    .join("\n\n")
}

export async function loadFilePreview(target: "profile" | "goals" | "plan" | "rules" | "notes"): Promise<string> {
  const mapping = {
    profile: profilePath(),
    goals: goalsPath(),
    plan: currentPlanPath(),
    rules: coachRulesPath(),
    notes: path.join(forgeDir(), "memory", "coach-notes.md"),
  }
  const selected = mapping[target]
  return `${selected}\n\n${await readMarkdown(selected)}`
}

export async function parseCheckinNote(note: string): Promise<ParsedCheckInInput> {
  const system = await loadPrompt("system")
  const response = await chat({
    system,
    user: `Parse this daily check-in note into a JSON object matching this schema:
{
  "weight_kg": float or null,
  "sleep_hours": float,
  "sleep_quality": int 1-10,
  "energy": int 1-10,
  "stress": int 1-10,
  "soreness": [{"region": str, "level": int 0-10}],
  "pain_flag": bool,
  "pain_description": str,
  "motivation": int 1-10,
  "available_time_min": int,
  "steps_yesterday": int or null,
  "nutrition_adherence": int 1-10 or null,
  "note": str
}

Use reasonable defaults for any missing fields (sleep_hours=7, quality/energy/motivation=7, stress=3).

Check-in note:
${note}

Respond with ONLY the JSON object, no explanation.`,
    temperature: 0.1,
    maxTokens: 512,
  })
  return parseJsonBlock<ParsedCheckInInput>(response)
}

export async function parseWorkoutNote(note: string, dateIso: string): Promise<WorkoutLog> {
  const response = await chat({
    system: await loadPrompt("system"),
    user: `Parse this workout log into JSON matching this schema exactly:
{
  "exercises": [
    {
      "name": str,
      "sets": [{"reps": int or null, "load_kg": float or null, "rpe": float or null, "rir": int or null, "note": str}],
      "pain_during": int 0-10,
      "form_note": str,
      "substitution_for": str,
      "skipped": bool
    }
  ],
  "session_duration_min": int or null,
  "overall_difficulty": int 1-10 or null,
  "raw_note": str,
  "missed_work": str
}

Workout note:
${note}

Respond with ONLY the JSON object, no explanation.`,
    temperature: 0.1,
    maxTokens: 1024,
  })

  const parsed = parseJsonBlock<{
    exercises: ExerciseLog[]
    session_duration_min?: number
    overall_difficulty?: number
    raw_note?: string
    missed_work?: string
  }>(response)

  return {
    date: dateIso,
    exercises: parsed.exercises ?? [],
    session_duration_min: parsed.session_duration_min,
    overall_difficulty: parsed.overall_difficulty,
    raw_note: note,
    missed_work: parsed.missed_work ?? "",
  }
}

function parseJsonBlock<T>(raw: string): T {
  let cleaned = raw.trim()
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```[a-zA-Z]*\n?/, "").replace(/```$/, "").trim()
  }
  return JSON.parse(cleaned) as T
}

async function weeklyCompletion(todayIso: string): Promise<string> {
  const today = new Date(todayIso)
  const weekStart = new Date(today)
  weekStart.setDate(today.getDate() - today.getDay() + (today.getDay() === 0 ? -6 : 1))
  let count = 0
  for (let index = 0; index < 7; index += 1) {
    const day = new Date(weekStart)
    day.setDate(weekStart.getDate() + index)
    if (day > today) break
    const iso = day.toISOString().slice(0, 10)
    if (await fileExists(workoutLogPath(iso))) count += 1
  }
  return `${count} workout(s) logged this week`
}

async function collectNutritionLogs(days: number): Promise<string> {
  const today = new Date()
  const chunks: string[] = []
  for (let index = 0; index < days; index += 1) {
    const day = new Date(today)
    day.setDate(today.getDate() - index)
    const iso = day.toISOString().slice(0, 10)
    const filePath = nutritionLogPath(iso)
    if (await fileExists(filePath)) chunks.push(await readMarkdown(filePath))
  }
  return chunks.reverse().join("\n\n---\n\n")
}

function matchesExercise(exercise: ExerciseLibraryEntry, query: string, category: string, muscle: string): boolean {
  const normalizedQuery = query.trim().toLowerCase()
  const normalizedCategory = category.trim().toLowerCase()
  const normalizedMuscle = muscle.trim().toLowerCase()

  if (normalizedCategory && exercise.category.toLowerCase() !== normalizedCategory) return false
  if (
    normalizedMuscle &&
    !exercise.primary_muscles.some((item) => item.toLowerCase().includes(normalizedMuscle)) &&
    !exercise.secondary_muscles.some((item) => item.toLowerCase().includes(normalizedMuscle))
  ) {
    return false
  }
  if (!normalizedQuery) return true
  return (
    exercise.name.toLowerCase().includes(normalizedQuery) ||
    exercise.category.toLowerCase().includes(normalizedQuery) ||
    exercise.primary_muscles.some((item) => item.toLowerCase().includes(normalizedQuery)) ||
    exercise.equipment.some((item) => item.toLowerCase().includes(normalizedQuery))
  )
}

async function fileExists(filePath: string): Promise<boolean> {
  return Bun.file(filePath).exists()
}

function isoWeekNumber(date: Date): string {
  const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const dayNum = temp.getUTCDay() || 7
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
  return String(week).padStart(2, "0")
}
