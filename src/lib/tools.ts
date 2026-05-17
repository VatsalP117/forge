import { z } from "zod"

import { chat, loadPrompt } from "./ai.ts"
import { scoreReadiness } from "./readiness.ts"
import { initializeProfile, type InitValues } from "./setup.ts"
import { getTrendSummary } from "./trends.ts"
import { parsedCheckInInputSchema, parsedWorkoutSchema, type MemoryPatchRequest, memoryPatchRequestSchema, ValidationAdapter } from "./validation.ts"
import type { CheckIn, ExerciseHistoryEntry, ParsedCheckInInput, ReadinessScore, WorkoutLog } from "./types.ts"
import { recordExercise } from "./progression.ts"

const initValuesSchema: z.ZodType<InitValues> = z.object({
  name: z.string().trim().min(1),
  age: z.number().int().min(13).max(99),
  sex: z.string().trim().min(1),
  height_cm: z.number().positive(),
  weight_kg: z.number().positive(),
  timezone: z.string().trim().min(1),
  primary_goal: z.enum(["muscle_gain", "fat_loss", "strength", "recomposition", "endurance", "general_health", "sport_performance"]),
  time_horizon_weeks: z.number().int().min(1).max(104),
  training_level: z.enum(["beginner", "intermediate", "advanced"]),
  days_per_week: z.number().int().min(1).max(7),
  session_length: z.number().int().min(10).max(300),
  min_session: z.number().int().min(0).max(180),
  equipment: z.array(z.string().trim().min(1)).min(1),
  injuries: z.string(),
  avoided_movements: z.string(),
  nutrition_mode: z.enum(["none", "protein_habits", "calories_macros"]),
  calorie_target: z.number().int().min(0).max(10000),
  protein_target: z.number().int().min(0).max(1000),
  coaching_style: z.enum(["direct", "gentle", "analytical", "minimalist", "motivational", "mixed"]),
})

const checkInSchema: z.ZodType<CheckIn> = z.object({
  date: z.string().trim().min(1),
  weight_kg: z.number().positive().optional(),
  sleep_hours: z.number().min(0).max(24),
  sleep_quality: z.number().int().min(1).max(10),
  energy: z.number().int().min(1).max(10),
  stress: z.number().int().min(1).max(10),
  soreness: z.array(z.object({ region: z.string(), level: z.number().int().min(0).max(10) })),
  max_soreness: z.number().int().min(0).max(10),
  pain_flag: z.boolean(),
  pain_description: z.string(),
  motivation: z.number().int().min(1).max(10),
  available_time_min: z.number().int().min(0).max(600),
  schedule_constraints: z.string(),
  steps_yesterday: z.number().int().min(0).optional(),
  nutrition_adherence: z.number().int().min(1).max(10).optional(),
  note: z.string(),
})

const readinessScoreSchema: z.ZodType<ReadinessScore> = z.object({
  date: z.string().trim().min(1),
  status: z.enum(["green", "yellow", "red"]),
  score: z.number().int().min(0).max(100),
  reasons: z.array(z.string()),
  recommended_adjustments: z.array(z.string()),
})

const progressionInputSchema = z.object({
  name: z.string().trim().min(1),
  setsCompleted: z.number().int().min(1),
  repsAchieved: z.array(z.number().int().min(0)).min(1),
  loadKg: z.number().min(0),
  rpe: z.number().min(0).max(10).optional(),
  repRangeTop: z.number().int().min(1),
  logDate: z.string().trim().min(1),
})

const progressionOutputSchema: z.ZodType<ExerciseHistoryEntry> = z.object({
  date: z.string().trim().min(1),
  sets: z.number().int().min(1),
  reps: z.array(z.number().int()),
  load_kg: z.number().min(0),
  rpe: z.number().min(0).max(10).optional(),
  next_action: z.enum(["progress", "repeat", "regress"]),
  next_load_kg: z.number().min(0),
  summary: z.string(),
})

type Tool<Input, Output> = {
  name: string
  description: string
  inputSchema: z.ZodType<Input>
  outputSchema: z.ZodType<Output>
  execute: (input: Input) => Promise<Output>
}

type ChatResponder = typeof chat

export class ToolRegistry {
  private readonly tools = new Map<string, Tool<unknown, unknown>>()

  register<Input, Output>(tool: Tool<Input, Output>): void {
    this.tools.set(tool.name, tool as Tool<unknown, unknown>)
  }

  listAvailable(): string[] {
    return [...this.tools.keys()].sort()
  }

  async execute<Input, Output>(name: string, input: Input): Promise<Output> {
    const tool = this.tools.get(name)
    if (!tool) throw new Error(`Unknown tool: ${name}`)
    const parsedInput = tool.inputSchema.parse(input)
    const result = await tool.execute(parsedInput)
    return tool.outputSchema.parse(result) as Output
  }
}

export function createDefaultToolRegistry(options?: {
  validation?: ValidationAdapter
  chatResponder?: ChatResponder
}): ToolRegistry {
  const validation = options?.validation ?? new ValidationAdapter()
  const runChat = options?.chatResponder ?? chat
  const registry = new ToolRegistry()

  registry.register({
    name: "initialize-profile",
    description: "Create the initial local-first coaching memory and settings files.",
    inputSchema: z.object({
      values: initValuesSchema,
      force: z.boolean().default(false),
    }),
    outputSchema: z.object({
      message: z.string(),
    }),
    execute: async ({ values }) => {
      await initializeProfile(values)
      return { message: "Forge initialized." }
    },
  })

  registry.register({
    name: "parse-checkin-note",
    description: "Parse a natural-language daily check-in into a validated structured payload.",
    inputSchema: z.object({
      note: z.string().trim().min(1),
    }),
    outputSchema: parsedCheckInInputSchema,
    execute: async ({ note }): Promise<ParsedCheckInInput> => {
      const system = await loadPrompt("system")
      const parsed = await validation.requestStructured({
        system,
        schema: parsedCheckInInputSchema,
        temperature: 0.1,
        maxTokens: 512,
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

Use reasonable defaults for missing fields (sleep_hours=7, quality/energy/motivation=7, stress=3). Respond with ONLY the JSON object.

Check-in note:
${note}`,
      })
      return {
        ...parsed,
        weight_kg: parsed.weight_kg ?? undefined,
        steps_yesterday: parsed.steps_yesterday ?? undefined,
        nutrition_adherence: parsed.nutrition_adherence ?? undefined,
      }
    },
  })

  registry.register({
    name: "score-readiness",
    description: "Score readiness from a validated check-in.",
    inputSchema: checkInSchema,
    outputSchema: readinessScoreSchema,
    execute: async (input) => scoreReadiness(input),
  })

  registry.register({
    name: "generate-checkin-commentary",
    description: "Generate concise AI commentary for a check-in and readiness result.",
    inputSchema: z.object({
      checkin: checkInSchema,
      readiness: readinessScoreSchema,
    }),
    outputSchema: z.string(),
    execute: async ({ checkin, readiness }) =>
      runChat({
        system: `${await loadPrompt("system")}\n\n${await loadPrompt("daily-checkin")}`,
        user: `Readiness score:
${JSON.stringify(readiness, null, 2)}

Check-in data:
${JSON.stringify(checkin, null, 2)}`,
      }),
  })

  registry.register({
    name: "build-context",
    description: "Build the working coaching context from local-first state.",
    inputSchema: z.object({
      context: z.string(),
    }),
    outputSchema: z.string(),
    execute: async ({ context }) => context,
  })

  registry.register({
    name: "parse-workout-note",
    description: "Parse a workout note into a validated structured workout log.",
    inputSchema: z.object({
      note: z.string().trim().min(1),
    }),
    outputSchema: parsedWorkoutSchema,
    execute: async ({ note }) =>
      validation.requestStructured({
        system: await loadPrompt("system"),
        schema: parsedWorkoutSchema,
        temperature: 0.1,
        maxTokens: 1024,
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

Respond with ONLY the JSON object.

Workout note:
${note}`,
      }),
  })

  registry.register({
    name: "record-progression",
    description: "Apply the deterministic double-progression rule to an exercise exposure.",
    inputSchema: progressionInputSchema,
    outputSchema: progressionOutputSchema,
    execute: async (input) => recordExercise(input),
  })

  registry.register({
    name: "generate-today-plan",
    description: "Generate today's adapted workout from the full coaching context.",
    inputSchema: z.object({
      context: z.string().trim().min(1),
      readiness: z.unknown().nullable(),
      todayState: z.unknown().nullable(),
    }),
    outputSchema: z.string(),
    execute: async ({ context, readiness, todayState }) =>
      runChat({
        system: `${await loadPrompt("system")}\n\n${await loadPrompt("today")}`,
        user: `Generate today's adapted workout.

Context:
${context}

${readiness ? `Today's readiness: ${JSON.stringify(readiness)}` : "No check-in today — assume green readiness."}
${todayState ? `Today's state: ${JSON.stringify(todayState)}` : ""}`,
        maxTokens: 1024,
      }),
  })

  registry.register({
    name: "generate-workout-feedback",
    description: "Summarize workout implications for the next session.",
    inputSchema: z.object({
      workoutMarkdown: z.string().trim().min(1),
      currentPlan: z.string(),
    }),
    outputSchema: z.string(),
    execute: async ({ workoutMarkdown, currentPlan }) =>
      runChat({
        system: await loadPrompt("system"),
        user: `Based on this workout log, identify:
1. Any exercises where progression should happen next session.
2. Any exercises where load should be repeated or regressed.
3. Any pain or form concerns to carry forward.
4. One sentence of honest feedback on the session.

Workout:
${workoutMarkdown}

Current plan:
${currentPlan.slice(0, 2000)}

Keep response under 150 words.`,
      }),
  })

  registry.register({
    name: "generate-weekly-review",
    description: "Generate the weekly review narrative from full context.",
    inputSchema: z.object({
      isoWeek: z.string().trim().min(1),
      context: z.string().trim().min(1),
      nutritionLogs: z.string(),
      today: z.string().trim().min(1),
    }),
    outputSchema: z.string(),
    execute: async ({ isoWeek, context, nutritionLogs, today }) =>
      runChat({
        system: `${await loadPrompt("system")}\n\n${await loadPrompt("weekly-review")}`,
        user: `Run the weekly review for ${isoWeek}.

Context:
${context}

${nutritionLogs ? `Nutrition logs:\n${nutritionLogs}` : "No nutrition logs this week."}

Today is ${today}.

Produce the full weekly review following the format in your instructions.`,
        maxTokens: 2048,
        temperature: 0.3,
        thinking: true,
      }),
  })

  registry.register({
    name: "propose-memory-patches",
    description: "Propose structured, auditable memory patches for the plan and notes files.",
    inputSchema: z.object({
      reviewText: z.string().trim().min(1),
      currentPlan: z.string(),
      currentNotes: z.string(),
    }),
    outputSchema: memoryPatchRequestSchema,
    execute: async ({ reviewText, currentPlan, currentNotes }): Promise<MemoryPatchRequest> =>
      validation.requestStructured({
        system: await loadPrompt("system"),
        schema: memoryPatchRequestSchema,
        maxTokens: 1536,
        temperature: 0.2,
        thinking: true,
        user: `Based on this weekly review, propose patch-based updates for the current memory files.

Return JSON in this shape:
{
  "summary": "high-level summary",
  "patches": [
    {
      "target": "plan" | "notes",
      "section": "exact section heading without ##",
      "mode": "replace" | "append",
      "content": "new markdown body for that section",
      "reason": "why this patch is needed"
    }
  ]
}

Rules:
- Prefer small targeted patches over full rewrites.
- Patch only sections that materially changed.
- Use "plan" for current-plan.md and "notes" for coach-notes.md.
- If there is no meaningful change, return an empty patches array and explain that in summary.

Weekly review:
${reviewText}

Current plan:
${currentPlan}

Current notes:
${currentNotes}`,
      }),
  })

  registry.register({
    name: "generate-next-week-schedule",
    description: "Generate next week's concrete training schedule.",
    inputSchema: z.object({
      context: z.string().trim().min(1),
    }),
    outputSchema: z.string(),
    execute: async ({ context }) =>
      runChat({
        system: await loadPrompt("system"),
        user: `Generate a concrete training schedule for NEXT WEEK based on the context below.

Output format:
## Next Week Schedule

| Day       | Session        | Notes |
|-----------|----------------|-------|
| Monday    | ...            | ...   |

Then list:
- Any changes from the current week's plan and why.
- Key performance targets for the week.
- One behavioural focus for the week.

Context:
${context}

Be specific. Reference the current plan's day templates.`,
        maxTokens: 1024,
        temperature: 0.3,
        thinking: true,
      }),
  })

  registry.register({
    name: "ask-coach",
    description: "Answer a free-form coaching question against the available context.",
    inputSchema: z.object({
      context: z.string().trim().min(1),
      question: z.string().trim().min(1),
    }),
    outputSchema: z.string(),
    execute: async ({ context, question }) =>
      runChat({
        system: await loadPrompt("system"),
        user: `Context:
${context}

Question: ${question}`,
      }),
  })

  registry.register({
    name: "get-trend-summary",
    description: "Summarize the bodyweight trend.",
    inputSchema: z.object({}),
    outputSchema: z.string(),
    execute: async () => getTrendSummary(),
  })

  return registry
}
