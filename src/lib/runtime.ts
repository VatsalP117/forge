import { readFile } from "node:fs/promises"
import path from "node:path"

import { formatDailyLog, formatNutritionLog, formatWorkoutLog } from "./format.ts"
import { MemoryAdapter } from "./memory-adapter.ts"
import { StateManager } from "./state-manager.ts"
import { SafetyEnforcer, type SafetyViolation } from "./safety.ts"
import {
  bodyweightJsonlPath,
  coachNotesPath,
  coachRulesPath,
  currentPlanPath,
  dailyCheckinsJsonlPath,
  dailyLogPath,
  exercisesPath,
  forgeDir,
  goalsPath,
  isInitialized,
  loadExercises,
  nutritionLogPath,
  profilePath,
  readinessPath,
  settingsPath,
  todayStatePath,
  weeklyReviewPath,
  workoutLogPath,
  workoutsJsonlPath,
} from "./storage.ts"
import { EvaluationHarness } from "./evaluator.ts"
import { createDefaultToolRegistry, ToolRegistry } from "./tools.ts"
import type {
  CheckIn,
  ExerciseLibraryEntry,
  ExerciseLog,
  NutritionLog,
  ParsedCheckInInput,
  WorkoutLog,
} from "./types.ts"
import { ValidationAdapter } from "./validation.ts"

type RuntimeCommand =
  | { type: "initialize"; values: import("./setup.ts").InitValues; force: boolean }
  | { type: "checkin"; checkin: CheckIn }
  | { type: "checkin-note"; note: string }
  | { type: "today"; assumeGreen: boolean }
  | { type: "workout-note"; note: string; dateIso: string }
  | { type: "nutrition"; entry: NutritionLog }
  | { type: "status" }
  | { type: "doctor" }
  | { type: "review-week"; applyUpdates: boolean }
  | { type: "ask"; question: string; fullContext: boolean }
  | { type: "plan-next-week"; apply: boolean }
  | { type: "exercises-search"; query: string; category: string; muscle: string }
  | { type: "file-preview"; target: "profile" | "goals" | "plan" | "rules" | "notes" }

type RuntimeResult = {
  output: string
}

export class HarnessRuntime {
  constructor(
    private readonly registry: ToolRegistry = createDefaultToolRegistry(),
    private readonly state = new StateManager(),
    private readonly validation = new ValidationAdapter(),
    private readonly safety = new SafetyEnforcer(),
    private readonly memory = new MemoryAdapter(new StateManager()),
    private readonly evaluator = new EvaluationHarness(new StateManager()),
  ) {
    void this.validation
  }

  async execute(command: RuntimeCommand): Promise<RuntimeResult> {
    switch (command.type) {
      case "initialize":
        return { output: await this.initialize(command.values, command.force) }
      case "checkin":
        return { output: await this.runCheckin(command.checkin) }
      case "checkin-note":
        return { output: await this.runCheckinFromNote(command.note) }
      case "today":
        return { output: await this.generateTodayPlan(command.assumeGreen) }
      case "workout-note":
        return { output: await this.runWorkoutFromNote(command.note, command.dateIso) }
      case "nutrition":
        return { output: await this.runNutrition(command.entry) }
      case "status":
        return { output: await this.runStatus() }
      case "doctor":
        return { output: await this.runDoctor() }
      case "review-week":
        return { output: await this.runReviewWeek(command.applyUpdates) }
      case "ask":
        return { output: await this.runAsk(command.question, command.fullContext) }
      case "plan-next-week":
        return { output: await this.runPlanNextWeek(command.apply) }
      case "exercises-search":
        return { output: await this.runExercisesSearch(command.query, command.category, command.muscle) }
      case "file-preview":
        return { output: await this.loadFilePreview(command.target) }
    }
  }

  rootDir(): string {
    return this.state.root()
  }

  private async initialize(values: import("./setup.ts").InitValues, force: boolean): Promise<string> {
    if ((await isInitialized()) && !force) {
      return "Forge is already initialized.\nUse --force to rewrite your profile."
    }

    await this.registry.execute<{ values: import("./setup.ts").InitValues; force: boolean }, { message: string }>("initialize-profile", {
      values,
      force,
    })
    await this.state.recordRuntimeEvent({
      type: "initialize",
      timestamp: new Date().toISOString(),
      name: values.name,
      forge_dir: forgeDir(),
    })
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

  private async runCheckin(checkin: CheckIn): Promise<string> {
    await this.ensureInitialized()
    const readiness = await this.registry.execute<CheckIn, import("./types.ts").ReadinessScore>("score-readiness", checkin)
    const violations = this.safety.assessCheckin(checkin)

    await this.state.transaction("checkin", async (tx) => {
      if (checkin.weight_kg !== undefined) {
        tx.appendJsonl(
          bodyweightJsonlPath(),
          {
            date: checkin.date,
            weight_kg: checkin.weight_kg,
            time_of_day: "morning",
          },
          `Logged bodyweight for ${checkin.date}`,
        )
      }

      tx.appendJsonl(dailyCheckinsJsonlPath(), checkin, `Logged daily check-in for ${checkin.date}`)
      tx.writeJson(readinessPath(), readiness, `Updated readiness for ${checkin.date}`)
      tx.writeJson(
        todayStatePath(),
        {
          date: checkin.date,
          readiness_status: readiness.status,
          readiness_score: readiness.score,
          available_time_min: checkin.available_time_min,
          pain_flag: checkin.pain_flag,
          weight_kg: checkin.weight_kg,
        },
        `Updated today state for ${checkin.date}`,
      )
      tx.writeMarkdown(dailyLogPath(checkin.date), formatDailyLog(checkin, readiness), `Wrote daily log for ${checkin.date}`)
    })

    let commentary = ""
    try {
      commentary = await this.registry.execute("generate-checkin-commentary", { checkin, readiness })
    } catch (error) {
      commentary = `AI commentary unavailable: ${String(error)}`
    }

    await this.state.recordRuntimeEvent({
      type: "checkin",
      timestamp: new Date().toISOString(),
      date: checkin.date,
      readiness_status: readiness.status,
      readiness_score: readiness.score,
      safety_violations: violations,
    })

    return [
      `Status: ${readiness.status.toUpperCase()} (${readiness.score}/100)`,
      `Reasons: ${readiness.reasons.join(", ")}`,
      "",
      "Recommended adjustments:",
      ...readiness.recommended_adjustments.map((item) => `- ${item}`),
      violations.length > 0 ? `\n${this.safety.render(violations)}` : "",
      "",
      "Coach:",
      commentary,
      "",
      `Logged to ${dailyLogPath(checkin.date)}`,
    ]
      .filter(Boolean)
      .join("\n")
  }

  private async runCheckinFromNote(note: string): Promise<string> {
    const today = new Date().toISOString().slice(0, 10)
    const parsed = await this.registry.execute<{ note: string }, ParsedCheckInInput>("parse-checkin-note", { note })
    const soreness = parsed.soreness ?? []
    const checkin: CheckIn = {
      date: today,
      weight_kg: parsed.weight_kg ?? undefined,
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
      steps_yesterday: parsed.steps_yesterday ?? undefined,
      nutrition_adherence: parsed.nutrition_adherence ?? undefined,
      note: parsed.note || note,
    }
    return this.runCheckin(checkin)
  }

  private async generateTodayPlan(assumeGreen: boolean): Promise<string> {
    await this.ensureInitialized()
    const readiness = await this.state.readJson<Record<string, unknown> | null>(readinessPath(), null)
    const todayState = await this.state.readJson<Record<string, unknown> | null>(todayStatePath(), null)
    if (!readiness && !assumeGreen) throw new Error("No check-in found for today. Run forge checkin first.")

    const context = await this.state.buildContext({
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

    const plan = await this.registry.execute<{ context: string; readiness: unknown; todayState: unknown }, string>("generate-today-plan", {
      context,
      readiness,
      todayState,
    })
    const readinessSummary = readiness ? String((readiness as { status?: string }).status ?? "unknown") : assumeGreen ? "green" : "unknown"
    const violations = this.safety.assessRecommendation(
      {
        date: new Date().toISOString().slice(0, 10),
        status: readinessSummary === "green" || readinessSummary === "yellow" || readinessSummary === "red" ? readinessSummary : "green",
        score: Number((readiness as { score?: number } | null)?.score ?? 100),
        reasons: Array.isArray((readiness as { reasons?: unknown[] } | null)?.reasons) ? ((readiness as { reasons: string[] }).reasons ?? []) : [],
        recommended_adjustments: Array.isArray((readiness as { recommended_adjustments?: unknown[] } | null)?.recommended_adjustments)
          ? ((readiness as { recommended_adjustments: string[] }).recommended_adjustments ?? [])
          : [],
      },
      plan,
    )

    if (violations.some((violation) => violation.severity === "block")) {
      const fallback = [
        "Status: red",
        "Reason: safety enforcement blocked the generated recommendation.",
        "",
        "Today:",
        "1. 20-30 min easy walk or bike",
        "2. Light mobility for painful or sore areas",
        "3. Stop if symptoms escalate",
        "",
        "Log: pain level, symptom changes, and whether movement felt better or worse afterward.",
        "",
        this.safety.render(violations),
      ].join("\n")
      return fallback
    }

    return violations.length > 0 ? `${plan}\n\n${this.safety.render(violations)}` : plan
  }

  private async runWorkoutFromNote(note: string, dateIso: string): Promise<string> {
    await this.ensureInitialized()
    const parsed = await this.registry.execute<{ note: string }, Omit<WorkoutLog, "date">>("parse-workout-note", { note })
    const workout: WorkoutLog = {
      date: dateIso,
      exercises: parsed.exercises ?? [],
      session_duration_min: parsed.session_duration_min ?? undefined,
      overall_difficulty: parsed.overall_difficulty ?? undefined,
      raw_note: note,
      missed_work: parsed.missed_work ?? "",
    }

    const workoutMarkdown = formatWorkoutLog(workout)
    const progressionNotes: string[] = []
    let progressions = 0
    let regressions = 0

    for (const exercise of workout.exercises) {
      if (exercise.skipped || exercise.sets.length === 0) continue
      const progression = await this.maybeRecordProgression(exercise, workout.date)
      if (!progression) continue
      progressionNotes.push(`- ${exercise.name}: ${progression.summary}`)
      if (progression.next_action === "progress") progressions += 1
      if (progression.next_action === "regress") regressions += 1
    }

    const violations = this.safety.assessWorkout(workout)

    await this.state.transaction("workout-log", async (tx) => {
      tx.appendJsonl(workoutsJsonlPath(), workout, `Logged workout for ${workout.date}`)
      tx.writeMarkdown(workoutLogPath(workout.date), workoutMarkdown, `Wrote workout log for ${workout.date}`)
    })

    if (violations.length > 0) {
      await this.memory.appendCoachObservation(
        `Workout Observation ${workout.date}`,
        violations.map((violation) => `- ${violation.message} ${violation.remedy}`).join("\n"),
        `Captured workout safety observations for ${workout.date}`,
      )
    }

    const readiness = await this.state.readJson<{ status?: import("./types.ts").ReadinessStatus } | null>(readinessPath(), null)
    await this.evaluator.recordOutcome({
      date: workout.date,
      readiness_status: readiness?.status ?? "unknown",
      outcome: violations.some((violation) => violation.severity === "block") || workout.missed_work ? "modified" : workout.exercises.length === 0 ? "skipped" : "completed",
      progressions,
      regressions,
      warnings: violations.length,
    })

    let feedback = ""
    try {
      feedback = await this.registry.execute("generate-workout-feedback", {
        workoutMarkdown,
        currentPlan: await this.state.readMarkdown(currentPlanPath()),
      })
    } catch (error) {
      feedback = `AI feedback unavailable: ${String(error)}`
    }

    return [
      workoutMarkdown,
      "",
      progressionNotes.length > 0 ? "Progression Tracking:" : "",
      ...progressionNotes,
      violations.length > 0 ? `\n${this.safety.render(violations)}` : "",
      "",
      "Coach Feedback:",
      feedback,
      "",
      `Saved to ${workoutLogPath(workout.date)}`,
    ]
      .filter(Boolean)
      .join("\n")
  }

  private async runNutrition(entry: NutritionLog): Promise<string> {
    await this.ensureInitialized()
    const markdown = formatNutritionLog(entry)
    await this.state.transaction("nutrition-log", async (tx) => {
      tx.writeMarkdown(nutritionLogPath(entry.date), markdown, `Wrote nutrition log for ${entry.date}`)
    })
    return `${markdown}\n\nSaved to ${nutritionLogPath(entry.date)}`
  }

  private async runStatus(): Promise<string> {
    if (!(await isInitialized())) return "Forge not initialized. Run forge init."
    const today = new Date().toISOString().slice(0, 10)
    const readiness = await this.state.readJson<Record<string, unknown> | null>(readinessPath(), null)
    const todayState = await this.state.readJson<Record<string, unknown> | null>(todayStatePath(), null)
    const weightTrend = await this.registry.execute<{}, string>("get-trend-summary", {})
    const metrics = await this.evaluator.getMetrics()

    const lines = [`Date: ${today}`]
    if (readiness?.date === today) {
      lines.push(`Readiness: ${String(readiness.status).toUpperCase()} (${readiness.score}/100)`)
      const reasons = Array.isArray(readiness.reasons) ? readiness.reasons.join(", ") : ""
      if (reasons) lines.push(`Reasons: ${reasons}`)
    } else {
      lines.push("Readiness: No check-in today — run forge checkin")
    }

    if (todayState?.date === today) lines.push(`Available time: ${todayState.available_time_min} min`)
    lines.push(`This week: ${await this.weeklyCompletion(today)}`)
    lines.push(`Weight trend: ${weightTrend}`)
    if (todayState?.pain_flag) lines.push("Pain flag: Active — see daily log")
    if (metrics.readinessCompletionRate !== null) lines.push(`Completion rate: ${metrics.readinessCompletionRate}%`)
    if (metrics.progressionRate !== null) lines.push(`Progression hit rate: ${metrics.progressionRate}%`)
    if (Object.keys(metrics.adherenceByReadiness).length > 0) {
      lines.push(
        `Adherence by readiness: ${Object.entries(metrics.adherenceByReadiness)
          .map(([status, value]) => `${status}=${value}%`)
          .join(", ")}`,
      )
    }
    lines.push(`Next step: ${todayState?.date === today ? "forge today" : "forge checkin -> forge today"}`)
    return lines.join("\n")
  }

  private async runDoctor(): Promise<string> {
    const checks: Array<{ name: string; passed: boolean; note: string }> = []
    const push = (name: string, passed: boolean, note = "") => checks.push({ name, passed, note })

    push("settings.json exists", await fileExists(settingsPath()), "Run forge init")
    push("settings.json is valid JSON", await isValidJson(settingsPath()), "Repair or rerun forge init")
    push("Forge initialized", await isInitialized(), "Run forge init")
    push("memory/profile.md exists", await fileExists(profilePath()), "Run forge init")
    push("memory/goals.md exists", await fileExists(goalsPath()), "Run forge init")
    push("memory/current-plan.md exists", await fileExists(currentPlanPath()), "Run forge init")
    push("memory/coach-rules.md exists", await fileExists(coachRulesPath()), "Run forge init")
    push("memory/coach-notes.md exists", await fileExists(coachNotesPath()), "Run forge init")
    push("profile has identity section", await fileContains(profilePath(), "## Identity"), "Recreate or patch profile.md")
    push("plan has block info section", await fileContains(currentPlanPath(), "## Block Info"), "Recreate or patch current-plan.md")
    push("exercise library exists", await fileExists(exercisesPath()), "Run forge init")
    push("patch journal parses", await this.jsonlParses(this.state.patchJournalPath()), "Repair patch-journal.jsonl")
    push("runtime events parse", await this.jsonlParses(this.state.runtimeEventsPath()), "Repair runtime-events.jsonl")
    push("outcomes parse", await this.jsonlParses(this.state.outcomesPath()), "Repair outcomes.jsonl")
    push("OpenAI API key set", Boolean(process.env.OPENAI_API_KEY), "Set OPENAI_API_KEY in .env")

    const lines = checks.map((check) => `${check.passed ? "✓" : "✗"} ${check.name}${check.passed ? "" : ` — ${check.note}`}`)
    const failed = checks.filter((check) => !check.passed).length
    lines.push(failed === 0 ? "\nAll checks passed." : `\n${failed} issue(s) found.`)
    return lines.join("\n")
  }

  private async runReviewWeek(applyUpdates: boolean): Promise<string> {
    await this.ensureInitialized()
    const today = new Date()
    const isoWeek = `${today.getFullYear()}-W${isoWeekNumber(today)}`
    const context = await this.state.buildContext({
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

    const nutritionLogs = await this.collectNutritionLogs(7)
    const reviewText = await this.registry.execute<
      { isoWeek: string; context: string; nutritionLogs: string; today: string },
      string
    >("generate-weekly-review", {
      isoWeek,
      context,
      nutritionLogs,
      today: today.toISOString().slice(0, 10),
    })
    const reviewMarkdown = `# Weekly Review — ${isoWeek}\n\n*Generated: ${today.toISOString().slice(0, 10)}*\n\n${reviewText}`

    await this.state.transaction("weekly-review", async (tx) => {
      tx.writeMarkdown(weeklyReviewPath(isoWeek), reviewMarkdown, `Wrote weekly review ${isoWeek}`)
    })

    let patchSummary = ""
    if (applyUpdates) {
      const request = await this.registry.execute<{ reviewText: string; currentPlan: string; currentNotes: string }, import("./validation.ts").MemoryPatchRequest>(
        "propose-memory-patches",
        {
        reviewText,
        currentPlan: await this.state.readMarkdown(currentPlanPath()),
        currentNotes: await this.state.readMarkdown(coachNotesPath()),
        },
      )
      const applied = await this.memory.applyPatchRequest(request)
      patchSummary =
        applied.length === 0
          ? "\nNo memory patches were needed."
          : `\nApplied memory patches:\n${applied.map((patch) => `- ${patch.target}:${patch.section} (${patch.mode})`).join("\n")}`
    }

    return `${reviewText}\n\nSaved to ${weeklyReviewPath(isoWeek)}${patchSummary}`
  }

  private async runAsk(question: string, fullContext: boolean): Promise<string> {
    await this.ensureInitialized()
    const context = await this.state.buildContext({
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
    return this.registry.execute("ask-coach", { context, question })
  }

  private async runPlanNextWeek(apply: boolean): Promise<string> {
    await this.ensureInitialized()
    const context = await this.state.buildContext({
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
    const schedule = await this.registry.execute<{ context: string }, string>("generate-next-week-schedule", { context })
    if (apply) {
      await this.memory.applyPatchRequest({
        summary: "Updated next week schedule",
        patches: [
          {
            target: "plan",
            section: "Next Week Schedule",
            mode: "replace",
            content: schedule.replace(/^## Next Week Schedule\s*/i, "").trim(),
            reason: "Refresh the plan with the generated next-week schedule.",
          },
        ],
      })
    }
    return `${schedule}${apply ? "\n\nPatched current-plan.md" : ""}`
  }

  private async runExercisesSearch(query: string, category: string, muscle: string): Promise<string> {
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

  private async loadFilePreview(target: "profile" | "goals" | "plan" | "rules" | "notes"): Promise<string> {
    const mapping = {
      profile: profilePath(),
      goals: goalsPath(),
      plan: currentPlanPath(),
      rules: coachRulesPath(),
      notes: coachNotesPath(),
    }
    const selected = mapping[target]
    return `${selected}\n\n${await this.state.readMarkdown(selected)}`
  }

  private async maybeRecordProgression(exercise: ExerciseLog, logDate: string): Promise<import("./types.ts").ExerciseHistoryEntry | null> {
    const loads = exercise.sets.map((set) => set.load_kg).filter((value): value is number => value !== undefined && value !== null)
    const reps = exercise.sets.map((set) => set.reps).filter((value): value is number => value !== undefined && value !== null)
    const rpes = exercise.sets.map((set) => set.rpe).filter((value): value is number => value !== undefined && value !== null)
    if (loads.length === 0 || reps.length === 0) return null

    return this.registry.execute<
      { name: string; setsCompleted: number; repsAchieved: number[]; loadKg: number; rpe?: number; repRangeTop: number; logDate: string },
      import("./types.ts").ExerciseHistoryEntry
    >("record-progression", {
      name: exercise.name,
      setsCompleted: exercise.sets.length,
      repsAchieved: reps,
      loadKg: Math.max(...loads),
      rpe: rpes.length > 0 ? rpes.reduce((sum, value) => sum + value, 0) / rpes.length : undefined,
      repRangeTop: Math.max(...reps),
      logDate,
    })
  }

  private async ensureInitialized(): Promise<void> {
    if (!(await isInitialized())) throw new Error("Run forge init first.")
  }

  private async weeklyCompletion(todayIso: string): Promise<string> {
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

  private async collectNutritionLogs(days: number): Promise<string> {
    const today = new Date()
    const chunks: string[] = []
    for (let index = 0; index < days; index += 1) {
      const day = new Date(today)
      day.setDate(today.getDate() - index)
      const iso = day.toISOString().slice(0, 10)
      const filePath = nutritionLogPath(iso)
      if (await fileExists(filePath)) chunks.push(await this.state.readMarkdown(filePath))
    }
    return chunks.reverse().join("\n\n---\n\n")
  }

  private async jsonlParses(target: string): Promise<boolean> {
    if (!(await fileExists(target))) return true
    const content = await readFile(target, "utf8")
    try {
      for (const line of content.split("\n").map((line) => line.trim()).filter(Boolean)) {
        JSON.parse(line)
      }
      return true
    } catch {
      return false
    }
  }
}

export function createHarnessRuntime(options?: {
  registry?: ToolRegistry
  state?: StateManager
  validation?: ValidationAdapter
  safety?: SafetyEnforcer
  memory?: MemoryAdapter
  evaluator?: EvaluationHarness
}): HarnessRuntime {
  const state = options?.state ?? new StateManager()
  return new HarnessRuntime(
    options?.registry ?? createDefaultToolRegistry({ validation: options?.validation }),
    state,
    options?.validation ?? new ValidationAdapter(),
    options?.safety ?? new SafetyEnforcer(),
    options?.memory ?? new MemoryAdapter(state),
    options?.evaluator ?? new EvaluationHarness(state),
  )
}

let defaultRuntime: HarnessRuntime | null = null

export function getDefaultRuntime(): HarnessRuntime {
  if (!defaultRuntime || defaultRuntime.rootDir() !== forgeDir()) {
    defaultRuntime = createHarnessRuntime()
  }
  return defaultRuntime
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

async function fileExists(target: string): Promise<boolean> {
  return Bun.file(target).exists()
}

async function fileContains(target: string, needle: string): Promise<boolean> {
  if (!(await fileExists(target))) return false
  return (await readFile(target, "utf8")).includes(needle)
}

async function isValidJson(target: string): Promise<boolean> {
  if (!(await fileExists(target))) return false
  try {
    JSON.parse(await readFile(target, "utf8"))
    return true
  } catch {
    return false
  }
}

function isoWeekNumber(date: Date): string {
  const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const dayNum = temp.getUTCDay() || 7
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
  return String(week).padStart(2, "0")
}
