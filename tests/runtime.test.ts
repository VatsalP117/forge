import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

import { buildCli } from "../src/index.ts"
import { dailyLogPath, nutritionLogPath, readinessPath, todayStatePath, readJson, readMarkdown } from "../src/lib/storage.ts"
import type { CheckIn } from "../src/lib/types.ts"
import { runCheckin, runExercisesSearch, runInitialize, runNutritionLog, runStatus } from "../src/lib/workflows.ts"
import { generateBashCompletion, generateFishCompletion, generateZshCompletion } from "../src/lib/completions.ts"

const originalEnv = {
  FORGE_DIR: process.env.FORGE_DIR,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
}

let sandboxDir = ""

beforeEach(async () => {
  sandboxDir = await mkdtemp(path.join(tmpdir(), "forge-bun-test-"))
  process.env.FORGE_DIR = sandboxDir
  delete process.env.OPENAI_API_KEY
})

afterEach(async () => {
  if (originalEnv.FORGE_DIR === undefined) delete process.env.FORGE_DIR
  else process.env.FORGE_DIR = originalEnv.FORGE_DIR

  if (originalEnv.OPENAI_API_KEY === undefined) delete process.env.OPENAI_API_KEY
  else process.env.OPENAI_API_KEY = originalEnv.OPENAI_API_KEY

  if (sandboxDir) await rm(sandboxDir, { recursive: true, force: true })
})

describe("Bun runtime workflows", () => {
  test("initialize + status preserve the local-first file model", async () => {
    const initOutput = await runInitialize(
      {
        name: "Vatsal",
        age: 25,
        sex: "male",
        height_cm: 175,
        weight_kg: 75,
        timezone: "Asia/Kolkata",
        primary_goal: "muscle_gain",
        time_horizon_weeks: 16,
        training_level: "intermediate",
        days_per_week: 4,
        session_length: 60,
        min_session: 30,
        equipment: ["barbell", "dumbbells", "machines"],
        injuries: "none",
        avoided_movements: "none",
        nutrition_mode: "calories_macros",
        calorie_target: 0,
        protein_target: 0,
        coaching_style: "mixed",
      },
      false,
    )

    expect(initOutput).toContain("Forge initialized.")
    await expect(stat(path.join(sandboxDir, "memory", "profile.md"))).resolves.toBeDefined()
    await expect(stat(path.join(sandboxDir, "memory", "current-plan.md"))).resolves.toBeDefined()

    const status = await runStatus()
    expect(status).toContain("Readiness: No check-in today")
    expect(status).toContain("forge checkin -> forge today")
  })

  test("check-in writes readiness, today state, and daily markdown log", async () => {
    await runInitialize(
      {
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
      false,
    )

    const date = "2026-05-16"
    const checkin: CheckIn = {
      date,
      weight_kg: 75.2,
      sleep_hours: 7.5,
      sleep_quality: 8,
      energy: 8,
      stress: 3,
      soreness: [{ region: "quads", level: 4 }],
      max_soreness: 4,
      pain_flag: false,
      pain_description: "",
      motivation: 8,
      available_time_min: 60,
      schedule_constraints: "",
      steps_yesterday: 9500,
      nutrition_adherence: 8,
      note: "Felt solid.",
    }

    const output = await runCheckin(checkin)
    expect(output).toContain("Status:")

    const readiness = await readJson<Record<string, unknown> | null>(readinessPath(), null)
    const todayState = await readJson<Record<string, unknown> | null>(todayStatePath(), null)
    const dailyLog = await readMarkdown(dailyLogPath(date))

    expect(readiness?.date).toBe(date)
    expect(todayState?.date).toBe(date)
    expect(dailyLog).toContain("# Daily Log")
    expect(dailyLog).toContain("Felt solid.")
  })

  test("nutrition logging and exercise search work without the Python runtime", async () => {
    await runInitialize(
      {
        name: "Vatsal",
        age: 25,
        sex: "male",
        height_cm: 175,
        weight_kg: 75,
        timezone: "Asia/Kolkata",
        primary_goal: "recomposition",
        time_horizon_weeks: 10,
        training_level: "intermediate",
        days_per_week: 4,
        session_length: 60,
        min_session: 30,
        equipment: ["barbell", "dumbbells"],
        injuries: "none",
        avoided_movements: "none",
        nutrition_mode: "calories_macros",
        calorie_target: 2200,
        protein_target: 170,
        coaching_style: "mixed",
      },
      false,
    )

    const date = "2026-05-16"
    await runNutritionLog({
      date,
      calories: 2200,
      protein_g: 170,
      carbs_g: 220,
      fats_g: 65,
      water_l: 3,
      meals: 4,
      adherence: 8,
      note: "Locked in.",
    })

    const nutritionLog = await readMarkdown(nutritionLogPath(date))
    expect(nutritionLog).toContain("2200")
    expect(nutritionLog).toContain("Locked in.")

    const results = await runExercisesSearch("squat", "", "")
    expect(results.toLowerCase()).toContain("squat")
  })

  test("CLI status command remains scriptable in the Bun port", async () => {
    const output: string[] = []
    const originalLog = console.log
    console.log = (...args: unknown[]) => {
      output.push(args.map(String).join(" "))
    }

    try {
      await buildCli(["status"]).parse()
    } finally {
      console.log = originalLog
    }

    expect(output.join("\n")).toContain("Forge not initialized. Run forge init.")
  })

  test("completion scripts are generated for all supported shells", () => {
    const bash = generateBashCompletion()
    expect(bash).toContain("_forge_completions")
    expect(bash).toContain("complete -F _forge_completions forge")

    const zsh = generateZshCompletion()
    expect(zsh).toContain("#compdef forge")
    expect(zsh).toContain("_forge_commands")

    const fish = generateFishCompletion()
    expect(fish).toContain("complete -c forge -f")
    expect(fish).toContain("init")
  })

  test("CLI completion command prints bash script", async () => {
    const output: string[] = []
    const originalLog = console.log
    console.log = (...args: unknown[]) => {
      output.push(args.map(String).join(" "))
    }

    try {
      await buildCli(["completion", "bash"]).parse()
    } finally {
      console.log = originalLog
    }

    expect(output.join("\n")).toContain("_forge_completions")
    expect(output.join("\n")).toContain("complete -F _forge_completions forge")
  })

  test("CLI completion command is sourceable when invoked through bun run", async () => {
    const proc = Bun.spawn(
      ["bun", "run", "src/index.ts", "completion", "bash"],
      {
        cwd: path.join(import.meta.dir, ".."),
        stdout: "pipe",
        stderr: "pipe",
        env: {
          ...process.env,
          FORGE_DIR: sandboxDir,
        },
      },
    )

    const stdout = await new Response(proc.stdout).text()
    const stderr = await new Response(proc.stderr).text()
    const exitCode = await proc.exited

    expect(exitCode).toBe(0)
    expect(stderr).toBe("")
    expect(stdout.startsWith("#!/usr/bin/env bash")).toBe(true)
    expect(stdout).toContain("complete -F _forge_completions forge")
    expect(stdout).not.toContain("injected env")
  })
})
