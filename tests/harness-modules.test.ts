import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

import { coachNotesPath, currentPlanPath, readJsonl, readMarkdown, settingsPath } from "../src/lib/storage.ts"
import { EvaluationHarness } from "../src/lib/evaluator.ts"
import { MemoryAdapter } from "../src/lib/memory-adapter.ts"
import { createHarnessRuntime } from "../src/lib/runtime.ts"
import { SafetyEnforcer } from "../src/lib/safety.ts"
import { StateManager } from "../src/lib/state-manager.ts"
import { createDefaultToolRegistry } from "../src/lib/tools.ts"
import { parsedCheckInInputSchema, ValidationAdapter } from "../src/lib/validation.ts"

const originalForgeDir = process.env.FORGE_DIR

let sandboxDir = ""

beforeEach(async () => {
  sandboxDir = await mkdtemp(path.join(tmpdir(), "forge-harness-test-"))
  process.env.FORGE_DIR = sandboxDir
})

afterEach(async () => {
  if (originalForgeDir === undefined) delete process.env.FORGE_DIR
  else process.env.FORGE_DIR = originalForgeDir

  if (sandboxDir) await rm(sandboxDir, { recursive: true, force: true })
})

describe("validation adapter", () => {
  test("retries invalid structured responses and returns validated data", async () => {
    const responses = [
      "not valid json",
      JSON.stringify({
        sleep_hours: 7,
        sleep_quality: 7,
        energy: 8,
        stress: 3,
        soreness: [],
        pain_flag: false,
        pain_description: "",
        motivation: 8,
        available_time_min: 60,
        note: "solid",
      }),
    ]

    const adapter = new ValidationAdapter(async () => {
      const next = responses.shift()
      if (!next) throw new Error("No response queued")
      return next
    })

    const parsed = await adapter.requestStructured({
      system: "system",
      user: "user",
      schema: parsedCheckInInputSchema,
    })

    expect(parsed.sleep_hours).toBe(7)
    expect(parsed.energy).toBe(8)
    expect(responses).toHaveLength(0)
  })
})

describe("state manager", () => {
  test("writes through transactions and records a patch journal", async () => {
    const state = new StateManager(sandboxDir)
    const target = path.join(sandboxDir, "memory", "notes.md")

    await state.transaction("seed-notes", async (tx) => {
      tx.writeMarkdown(target, "# Notes\n\nhello", "Seeded notes")
    })

    const markdown = await readMarkdown(target)
    const journal = await readJsonl<{ summary: string; target: string }>(state.patchJournalPath())

    expect(markdown).toContain("hello")
    expect(journal).toEqual([
      expect.objectContaining({
        summary: "Seeded notes",
        target: "memory/notes.md",
      }),
    ])
  })
})

describe("memory adapter", () => {
  test("applies targeted section patches and records memory history", async () => {
    const state = new StateManager(sandboxDir)
    const memory = new MemoryAdapter(state)

    await state.transaction("seed-memory", async (tx) => {
      tx.writeMarkdown(currentPlanPath(), "# Current Plan\n\n## Block Info\n\nold block", "Seeded plan")
      tx.writeMarkdown(coachNotesPath(), "# Coach Notes\n\n## Existing\n\nalready here", "Seeded notes")
    })

    const applied = await memory.applyPatchRequest({
      summary: "Update block and add observation",
      patches: [
        {
          target: "plan",
          section: "Block Info",
          mode: "replace",
          content: "new block",
          reason: "The block changed.",
        },
        {
          target: "notes",
          section: "Observation",
          mode: "append",
          content: "- Sleep was unstable before lower days.",
          reason: "Carry forward a coaching observation.",
        },
      ],
    })

    const plan = await readMarkdown(currentPlanPath())
    const notes = await readMarkdown(coachNotesPath())
    const history = await readJsonl<{ section: string }>(state.memoryHistoryPath())

    expect(applied).toHaveLength(2)
    expect(plan).toContain("## Block Info\n\nnew block")
    expect(notes).toContain("## Observation")
    expect(history.map((entry) => entry.section)).toEqual(["Block Info", "Observation"])
  })
})

describe("evaluation harness", () => {
  test("computes readiness adherence and progression metrics", async () => {
    const evaluator = new EvaluationHarness(new StateManager(sandboxDir))

    await evaluator.recordOutcome({
      date: "2026-05-16",
      readiness_status: "green",
      outcome: "completed",
      progressions: 2,
      regressions: 0,
      warnings: 0,
    })
    await evaluator.recordOutcome({
      date: "2026-05-17",
      readiness_status: "red",
      outcome: "modified",
      progressions: 0,
      regressions: 1,
      warnings: 1,
    })

    const metrics = await evaluator.getMetrics()

    expect(metrics.readinessCompletionRate).toBe(50)
    expect(metrics.progressionRate).toBe(67)
    expect(metrics.adherenceByReadiness).toEqual({
      green: 100,
      red: 0,
    })
  })
})

describe("safety enforcer", () => {
  test("blocks unsafe red-flag recommendations", () => {
    const safety = new SafetyEnforcer()
    const violations = safety.assessRecommendation(
      {
        date: "2026-05-17",
        status: "red",
        score: 25,
        reasons: ["sleep"],
        recommended_adjustments: ["rest"],
      },
      "Today: heavy squat 5x5 @ RPE 9 and an AMRAP finisher.",
    )

    expect(violations.some((violation) => violation.severity === "block")).toBe(true)
  })
})

describe("harness runtime", () => {
  test("falls back to a safe session when the generated plan violates safety constraints", async () => {
    const registry = createDefaultToolRegistry({
      chatResponder: async (input) => {
        if (input.user.includes("Generate today's adapted workout")) {
          return "Status: red\nReason: ignore fatigue.\n\nToday:\n1. Heavy squat — 5x5 @ RPE 9\n\nLog: top set."
        }
        return "commentary"
      },
    })
    const runtime = createHarnessRuntime({
      registry,
      state: new StateManager(sandboxDir),
    })

    await runtime.execute({
      type: "initialize",
      values: {
        name: "Vatsal",
        age: 25,
        sex: "male",
        height_cm: 175,
        weight_kg: 75,
        timezone: "Asia/Kolkata",
        primary_goal: "strength",
        time_horizon_weeks: 12,
        training_level: "intermediate",
        days_per_week: 4,
        session_length: 60,
        min_session: 30,
        equipment: ["barbell", "dumbbells"],
        injuries: "none",
        avoided_movements: "none",
        nutrition_mode: "calories_macros",
        calorie_target: 0,
        protein_target: 0,
        coaching_style: "mixed",
      },
      force: false,
    })

    await runtime.execute({
      type: "checkin",
      checkin: {
        date: "2026-05-17",
        sleep_hours: 4.5,
        sleep_quality: 2,
        energy: 2,
        stress: 9,
        soreness: [],
        max_soreness: 0,
        pain_flag: false,
        pain_description: "",
        motivation: 2,
        available_time_min: 30,
        schedule_constraints: "",
        note: "wrecked",
      },
    })

    const result = await runtime.execute({ type: "today", assumeGreen: false })

    expect(result.output).toContain("safety enforcement blocked")
    expect(result.output).toContain("easy walk")
    expect(await readMarkdown(settingsPath())).toContain("")
  })
})
