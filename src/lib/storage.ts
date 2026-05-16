import { mkdir, readFile, writeFile } from "node:fs/promises"
import { existsSync } from "node:fs"
import { homedir } from "node:os"
import path from "node:path"

import type {
  BodyWeightEntry,
  CheckIn,
  ExerciseLibraryEntry,
  NutritionLog,
  ReadinessScore,
  Settings,
  WorkoutLog,
} from "./types.ts"

export function defaultForgeDir(): string {
  return path.join(homedir(), ".forge")
}

export function forgeDir(): string {
  return process.env.FORGE_DIR ? path.resolve(process.env.FORGE_DIR) : defaultForgeDir()
}

export function repoRoot(): string {
  return path.resolve(import.meta.dir, "../..")
}

async function ensureParent(filePath: string): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true })
}

export async function readJson<T>(filePath: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(filePath, "utf8")) as T
  } catch {
    return fallback
  }
}

export async function writeJson(filePath: string, data: unknown): Promise<void> {
  await ensureParent(filePath)
  await writeFile(filePath, JSON.stringify(data, null, 2))
}

export async function readJsonl<T>(filePath: string): Promise<T[]> {
  try {
    const content = await readFile(filePath, "utf8")
    return content
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line) as T)
  } catch {
    return []
  }
}

export async function appendJsonl(filePath: string, entry: unknown): Promise<void> {
  await ensureParent(filePath)
  const line = `${JSON.stringify(entry)}\n`
  let existing = ""
  try {
    existing = await readFile(filePath, "utf8")
  } catch {}
  await writeFile(filePath, `${existing}${line}`)
}

export async function readMarkdown(filePath: string): Promise<string> {
  try {
    return await readFile(filePath, "utf8")
  } catch {
    return ""
  }
}

export async function writeMarkdown(filePath: string, content: string): Promise<void> {
  await ensureParent(filePath)
  await writeFile(filePath, content)
}

export function settingsPath(): string {
  return path.join(forgeDir(), "data", "settings.json")
}

export function profilePath(): string {
  return path.join(forgeDir(), "memory", "profile.md")
}

export function goalsPath(): string {
  return path.join(forgeDir(), "memory", "goals.md")
}

export function currentPlanPath(): string {
  return path.join(forgeDir(), "memory", "current-plan.md")
}

export function coachRulesPath(): string {
  return path.join(forgeDir(), "memory", "coach-rules.md")
}

export function coachNotesPath(): string {
  return path.join(forgeDir(), "memory", "coach-notes.md")
}

export function todayStatePath(): string {
  return path.join(forgeDir(), "state", "today.json")
}

export function readinessPath(): string {
  return path.join(forgeDir(), "state", "readiness.json")
}

export function trendsPath(): string {
  return path.join(forgeDir(), "state", "trends.json")
}

export function dailyLogPath(dateIso: string): string {
  return path.join(forgeDir(), "logs", "daily", `${dateIso}.md`)
}

export function workoutLogPath(dateIso: string): string {
  return path.join(forgeDir(), "logs", "workouts", `${dateIso}.md`)
}

export function nutritionLogPath(dateIso: string): string {
  return path.join(forgeDir(), "logs", "nutrition", `${dateIso}.md`)
}

export function weeklyReviewPath(isoWeek: string): string {
  return path.join(forgeDir(), "reviews", `${isoWeek}.md`)
}

export function workoutsJsonlPath(): string {
  return path.join(forgeDir(), "data", "workouts.jsonl")
}

export function bodyweightJsonlPath(): string {
  return path.join(forgeDir(), "data", "bodyweight.jsonl")
}

export function dailyCheckinsJsonlPath(): string {
  return path.join(forgeDir(), "data", "daily-checkins.jsonl")
}

export function exerciseHistoryPath(): string {
  return path.join(forgeDir(), "data", "exercise-history.json")
}

export function exercisesPath(): string {
  return path.join(forgeDir(), "data", "exercises.json")
}

export function promptOverridePath(name: string): string {
  return path.join(forgeDir(), "prompts", `${name}.md`)
}

export function bundledPromptPath(name: string): string {
  return path.join(repoRoot(), "forge", "prompts", `${name}.md`)
}

export function bundledExercisesPath(): string {
  return path.join(repoRoot(), "data", "exercises.json")
}

export async function isInitialized(): Promise<boolean> {
  const settings = await readJson<Partial<Settings>>(settingsPath(), {})
  return Boolean(settings.initialized)
}

export async function loadSettings(): Promise<Settings | null> {
  const settings = await readJson<Settings | null>(settingsPath(), null)
  return settings
}

export async function ensureExercisesSeeded(): Promise<void> {
  const target = exercisesPath()
  if (existsSync(target)) return
  const bundled = bundledExercisesPath()
  if (!existsSync(bundled)) return
  const content = await readFile(bundled, "utf8")
  await writeMarkdown(target, content)
}

export async function buildContext(options?: {
  includeProfile?: boolean
  includeGoals?: boolean
  includePlan?: boolean
  includeRules?: boolean
  includeNotes?: boolean
  includeToday?: boolean
  includeReadiness?: boolean
  lastNCheckins?: number
  lastNWorkouts?: number
}): Promise<string> {
  const {
    includeProfile = true,
    includeGoals = true,
    includePlan = true,
    includeRules = true,
    includeNotes = true,
    includeToday = true,
    includeReadiness = true,
    lastNCheckins = 7,
    lastNWorkouts = 5,
  } = options ?? {}

  const parts: string[] = []

  async function section(title: string, content: string): Promise<void> {
    if (content.trim()) parts.push(`## ${title}\n\n${content.trim()}`)
  }

  if (includeProfile) await section("Profile", await readMarkdown(profilePath()))
  if (includeGoals) await section("Goals", await readMarkdown(goalsPath()))
  if (includePlan) await section("Current Training Plan", await readMarkdown(currentPlanPath()))
  if (includeRules) await section("Coach Rules", await readMarkdown(coachRulesPath()))
  if (includeNotes) await section("Coach Notes", await readMarkdown(coachNotesPath()))

  if (includeReadiness) {
    const readiness = await readJson<ReadinessScore | null>(readinessPath(), null)
    if (readiness) await section("Readiness (Today)", JSON.stringify(readiness, null, 2))
  }

  if (includeToday) {
    const todayState = await readJson<Record<string, unknown> | null>(todayStatePath(), null)
    if (todayState) await section("Today State", JSON.stringify(todayState, null, 2))
  }

  const dailyDir = path.join(forgeDir(), "logs", "daily")
  if (existsSync(dailyDir)) {
    const dailyFiles = (await Bun.file(dailyDir).exists())
      ? (await Array.fromAsync(new Bun.Glob("*.md").scan({ cwd: dailyDir }))).sort().reverse().slice(0, lastNCheckins)
      : []
    for (const file of dailyFiles.reverse()) {
      await section(`Daily Log ${file.replace(/\.md$/, "")}`, await readMarkdown(path.join(dailyDir, file)))
    }
  }

  const workoutDir = path.join(forgeDir(), "logs", "workouts")
  if (existsSync(workoutDir)) {
    const workoutFiles = (await Bun.file(workoutDir).exists())
      ? (await Array.fromAsync(new Bun.Glob("*.md").scan({ cwd: workoutDir }))).sort().reverse().slice(0, lastNWorkouts)
      : []
    for (const file of workoutFiles.reverse()) {
      await section(`Workout Log ${file.replace(/\.md$/, "")}`, await readMarkdown(path.join(workoutDir, file)))
    }
  }

  return parts.join("\n\n---\n\n")
}

export async function loadExercises(): Promise<ExerciseLibraryEntry[]> {
  await ensureExercisesSeeded()
  return readJson<ExerciseLibraryEntry[]>(exercisesPath(), [])
}

export type PersistedModels = {
  settings?: Settings
  checkin?: CheckIn
  readiness?: ReadinessScore
  workout?: WorkoutLog
  nutrition?: NutritionLog
  bodyweight?: BodyWeightEntry
}
