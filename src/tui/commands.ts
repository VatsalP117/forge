import type { InitValues } from "../lib/setup.ts"
import { coachingStyles, goals, nutritionModes, trainingLevels, type NutritionLog } from "../lib/types.ts"

export type FileTarget = "profile" | "goals" | "plan" | "rules" | "notes"
export type SlashCommand =
  | "help"
  | "status"
  | "today"
  | "checkin"
  | "workout"
  | "nutrition"
  | "ask"
  | "review"
  | "doctor"
  | "plan"
  | "exercises"
  | "file"
  | "init"
  | "context"
  | "clear"

export type ParsedPromptInput =
  | {
      kind: "slash"
      command: SlashCommand
      body: string
      raw: string
    }
  | {
      kind: "ask"
      question: string
      raw: string
    }

const initTemplateBody = [
  "name: Vatsal",
  "age: 25",
  "sex: male",
  "height_cm: 175",
  "weight_kg: 75",
  "timezone: Asia/Kolkata",
  "primary_goal: muscle_gain",
  "time_horizon_weeks: 16",
  "training_level: intermediate",
  "days_per_week: 4",
  "session_length: 60",
  "min_session: 30",
  "equipment: barbell, dumbbells, machines, cables, cardio",
  "injuries: none",
  "avoided_movements: none",
  "nutrition_mode: calories_macros",
  "calorie_target: 0",
  "protein_target: 0",
  "coaching_style: mixed",
  "force: false",
].join("\n")

export const commandTemplates = {
  init: `/init ${initTemplateBody.split("\n").join("; ")}`,
  checkin: "/checkin Weight 75kg; Sleep 7.5h; Energy 7/10; Stress 3/10; Soreness quads 4/10; Motivation 8/10; Available time 60 min",
  workout: "/workout Bench press 3x8 @ 70kg rpe 8; Row 3x10 @ 55kg rpe 7; Squat 3x6 @ 100kg rpe 8; Session duration 65 min",
  nutrition: "/nutrition date: today; calories: 2200; protein_g: 170; carbs_g: 220; fats_g: 65; water_l: 3; meals: 4; adherence: 8; note: solid day",
} as const

function canonicalCommand(raw: string): SlashCommand {
  const normalized = raw.trim().toLowerCase()
  switch (normalized) {
    case "commands":
      return "help"
    case "check-in":
      return "checkin"
    default:
      return ([
        "help",
        "status",
        "today",
        "checkin",
        "workout",
        "nutrition",
        "ask",
        "review",
        "doctor",
        "plan",
        "exercises",
        "file",
        "init",
        "context",
        "clear",
      ] as const).includes(normalized as SlashCommand)
        ? (normalized as SlashCommand)
        : "help"
  }
}

export function parsePromptInput(rawInput: string): ParsedPromptInput | null {
  const normalized = rawInput.replace(/\r\n?/g, "\n").trim()
  if (!normalized) return null

  if (!normalized.startsWith("/")) {
    return {
      kind: "ask",
      question: normalized,
      raw: normalized,
    }
  }

  const [firstLine = "", ...restLines] = normalized.split("\n")
  const firstLineBody = firstLine.slice(1).trim()
  if (!firstLineBody) {
    return {
      kind: "slash",
      command: "help",
      body: "",
      raw: normalized,
    }
  }

  const [commandToken = "", ...inlineParts] = firstLineBody.split(/\s+/)
  const body = [inlineParts.join(" ").trim(), restLines.join("\n").trim()].filter(Boolean).join("\n").trim()

  return {
    kind: "slash",
    command: canonicalCommand(commandToken),
    body,
    raw: normalized,
  }
}

export function normalizeFileTarget(value: string): FileTarget {
  const normalized = value.trim().toLowerCase()
  if (normalized === "profile" || normalized === "goals" || normalized === "plan" || normalized === "rules" || normalized === "notes") {
    return normalized
  }
  return "profile"
}

function parseKeyValueDraft(draft: string): Record<string, string> {
  return Object.fromEntries(
    draft
      .replace(/\s*;\s*/g, "\n")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .flatMap((line) => {
        const separator = line.indexOf(":")
        if (separator === -1) return []
        const key = line.slice(0, separator).trim()
        const value = line.slice(separator + 1).trim()
        return key ? [[key, value]] : []
      }),
  )
}

function pickAllowed<const T extends readonly string[]>(options: T, value: string | undefined, fallback: T[number]): T[number] {
  return value && options.includes(value as T[number]) ? (value as T[number]) : fallback
}

export function parseInitDraft(draft: string): { values: InitValues; force: boolean } {
  const data = parseKeyValueDraft(draft)
  return {
    values: {
      name: data.name ?? "Vatsal",
      age: Number.parseInt(data.age ?? "25", 10),
      sex: data.sex ?? "male",
      height_cm: Number.parseFloat(data.height_cm ?? "175"),
      weight_kg: Number.parseFloat(data.weight_kg ?? "75"),
      timezone: data.timezone ?? "Asia/Kolkata",
      primary_goal: pickAllowed(goals, data.primary_goal, "muscle_gain"),
      time_horizon_weeks: Number.parseInt(data.time_horizon_weeks ?? "16", 10),
      training_level: pickAllowed(trainingLevels, data.training_level, "intermediate"),
      days_per_week: Number.parseInt(data.days_per_week ?? "4", 10),
      session_length: Number.parseInt(data.session_length ?? "60", 10),
      min_session: Number.parseInt(data.min_session ?? "30", 10),
      equipment: (data.equipment ?? "").split(",").map((item) => item.trim()).filter(Boolean),
      injuries: data.injuries ?? "none",
      avoided_movements: data.avoided_movements ?? "none",
      nutrition_mode: pickAllowed(nutritionModes, data.nutrition_mode, "calories_macros"),
      calorie_target: Number.parseInt(data.calorie_target ?? "0", 10),
      protein_target: Number.parseInt(data.protein_target ?? "0", 10),
      coaching_style: pickAllowed(coachingStyles, data.coaching_style, "mixed"),
    },
    force: ["true", "yes", "1"].includes((data.force ?? "false").toLowerCase()),
  }
}

export function parseNutritionDraft(draft: string): NutritionLog {
  const data = parseKeyValueDraft(draft)
  const today = new Date().toISOString().slice(0, 10)
  return {
    date: data.date === "today" || !data.date ? today : data.date,
    calories: data.calories ? Number.parseInt(data.calories, 10) : undefined,
    protein_g: data.protein_g ? Number.parseFloat(data.protein_g) : undefined,
    carbs_g: data.carbs_g ? Number.parseFloat(data.carbs_g) : undefined,
    fats_g: data.fats_g ? Number.parseFloat(data.fats_g) : undefined,
    water_l: data.water_l ? Number.parseFloat(data.water_l) : undefined,
    meals: data.meals ? Number.parseInt(data.meals, 10) : 0,
    adherence: data.adherence ? Number.parseInt(data.adherence, 10) : undefined,
    note: data.note ?? "",
  }
}

export function slashCommandsHelp(askFullContext: boolean): string {
  return [
    "/help - show available slash commands",
    "/status - readiness, completion, and weight trend snapshot",
    "/today [green] - generate today's training session",
    "/checkin <note> - parse a natural-language daily check-in",
    "/workout <note> - parse and save a workout log",
    "/nutrition <key:value; ...> - save nutrition data",
    "/review [preview] - weekly review (default applies updates; preview skips apply)",
    "/plan [apply] - next-week schedule preview (apply appends to plan)",
    "/doctor - validate setup and data health",
    "/exercises <query> - search the exercise library",
    "/file <profile|goals|plan|rules|notes> - preview a memory file",
    "/init <key:value; ...> - create or rewrite the profile",
    `/context <full|brief> - ask mode is currently ${askFullContext ? "full" : "brief"}`,
    "/clear - clear the transcript",
    "",
    "No slash command? Forge treats plain text as /ask.",
  ].join("\n")
}

export function compactCommandsPreview(askFullContext: boolean): string {
  return [
    "/status",
    "/today",
    "/checkin",
    "/workout",
    "/nutrition",
    "/review",
    "/plan",
    "/doctor",
    "/file plan",
    `/context ${askFullContext ? "full" : "brief"}`,
    "/help for full command docs",
  ].join("\n")
}
