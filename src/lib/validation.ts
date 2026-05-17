import { z } from "zod"

import { chat } from "./ai.ts"

export const sorenessRegionSchema = z.object({
  region: z.string().trim().min(1),
  level: z.number().int().min(0).max(10),
})

export const parsedCheckInInputSchema = z.object({
  weight_kg: z.number().positive().nullable().optional(),
  sleep_hours: z.number().min(0).max(24),
  sleep_quality: z.number().int().min(1).max(10),
  energy: z.number().int().min(1).max(10),
  stress: z.number().int().min(1).max(10),
  soreness: z.array(sorenessRegionSchema).default([]),
  pain_flag: z.boolean(),
  pain_description: z.string(),
  motivation: z.number().int().min(1).max(10),
  available_time_min: z.number().int().min(0).max(600),
  steps_yesterday: z.number().int().min(0).nullable().optional(),
  nutrition_adherence: z.number().int().min(1).max(10).nullable().optional(),
  note: z.string(),
})

export const exerciseSetSchema = z.object({
  reps: z.number().int().min(0).nullable().optional(),
  load_kg: z.number().min(0).nullable().optional(),
  rpe: z.number().min(0).max(10).nullable().optional(),
  rir: z.number().int().min(0).max(10).nullable().optional(),
  note: z.string().default(""),
})

export const exerciseLogSchema = z.object({
  name: z.string().trim().min(1),
  sets: z.array(exerciseSetSchema).default([]),
  pain_during: z.number().int().min(0).max(10),
  form_note: z.string(),
  substitution_for: z.string(),
  skipped: z.boolean(),
})

export const parsedWorkoutSchema = z.object({
  exercises: z.array(exerciseLogSchema).default([]),
  session_duration_min: z.number().int().min(0).max(600).nullable().optional(),
  overall_difficulty: z.number().int().min(1).max(10).nullable().optional(),
  raw_note: z.string().optional(),
  missed_work: z.string().default(""),
})

export const memoryPatchSchema = z.object({
  target: z.enum(["plan", "notes"]),
  section: z.string().trim().min(1),
  mode: z.enum(["replace", "append"]),
  content: z.string().trim().min(1),
  reason: z.string().trim().min(1),
})

export const memoryPatchRequestSchema = z.object({
  summary: z.string().trim().min(1),
  patches: z.array(memoryPatchSchema),
})

export type MemoryPatchRequest = z.infer<typeof memoryPatchRequestSchema>

export class ValidationError extends Error {
  readonly issues: string[]
  readonly raw: string

  constructor(message: string, issues: string[], raw: string) {
    super(message)
    this.name = "ValidationError"
    this.issues = issues
    this.raw = raw
  }
}

type StructuredResponder = (input: {
  system: string
  user: string
  temperature?: number
  maxTokens?: number
  thinking?: boolean
}) => Promise<string>

const defaultStructuredResponder: StructuredResponder = async (input) => chat(input)

export class ValidationAdapter {
  constructor(private readonly responder: StructuredResponder = defaultStructuredResponder) {}

  async requestStructured<T>(input: {
    system: string
    user: string
    schema: z.ZodType<T>
    temperature?: number
    maxTokens?: number
    thinking?: boolean
    maxRetries?: number
  }): Promise<T> {
    const maxRetries = input.maxRetries ?? 2
    let currentPrompt = input.user
    let lastError: ValidationError | null = null

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const raw = await this.responder({
        system: input.system,
        user: currentPrompt,
        temperature: input.temperature,
        maxTokens: input.maxTokens,
        thinking: input.thinking,
      })

      try {
        return parseStructuredJson(raw, input.schema)
      } catch (error) {
        if (!(error instanceof ValidationError)) throw error
        lastError = error
        currentPrompt = [
          input.user,
          "",
          "Your previous response did not satisfy the schema.",
          `Issues: ${error.issues.join("; ")}`,
          "Respond again with ONLY valid JSON. Do not include markdown fences or explanation.",
        ].join("\n")
      }
    }

    throw lastError ?? new ValidationError("Structured validation failed.", ["Unknown validation failure"], "")
  }
}

export function parseStructuredJson<T>(raw: string, schema: z.ZodType<T>): T {
  const extracted = extractJsonBlock(raw)
  let parsed: unknown

  try {
    parsed = JSON.parse(extracted)
  } catch (error) {
    throw new ValidationError(
      "Response was not valid JSON.",
      [error instanceof Error ? error.message : String(error)],
      raw,
    )
  }

  const result = schema.safeParse(parsed)
  if (!result.success) {
    throw new ValidationError("Response did not match the expected schema.", formatIssues(result.error), raw)
  }
  return result.data
}

function extractJsonBlock(raw: string): string {
  const trimmed = raw.trim()
  if (trimmed.startsWith("```")) {
    return trimmed.replace(/^```[a-zA-Z]*\n?/, "").replace(/```$/, "").trim()
  }

  const objectStart = trimmed.indexOf("{")
  const objectEnd = trimmed.lastIndexOf("}")
  if (objectStart !== -1 && objectEnd !== -1 && objectEnd > objectStart) {
    return trimmed.slice(objectStart, objectEnd + 1)
  }

  const arrayStart = trimmed.indexOf("[")
  const arrayEnd = trimmed.lastIndexOf("]")
  if (arrayStart !== -1 && arrayEnd !== -1 && arrayEnd > arrayStart) {
    return trimmed.slice(arrayStart, arrayEnd + 1)
  }

  return trimmed
}

function formatIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join(".") : "root"
    return `${path}: ${issue.message}`
  })
}
