import { spawn } from "node:child_process"

import yargs from "yargs"
import { hideBin } from "yargs/helpers"

import { PromptSession } from "./lib/prompt.ts"
import { coachingStyles, goals, nutritionModes, trainingLevels, type CheckIn, type NutritionLog } from "./lib/types.ts"
import { runAsk, runCheckin, runCheckinFromNote, runDoctor, runExercisesSearch, runInitialize, runNutritionLog, runPlanNextWeek, runReviewWeek, runStatus, runWorkoutFromNote, generateTodayPlan } from "./lib/workflows.ts"
import { coachNotesPath, coachRulesPath, currentPlanPath, goalsPath, profilePath } from "./lib/storage.ts"
import { generateBashCompletion, generateFishCompletion, generateZshCompletion, installCompletions } from "./lib/completions.ts"

export async function launchTui(): Promise<void> {
  const { runTui } = await import("./tui/app.tsx")
  await runTui()
}

function filePathForTarget(target: string): string {
  const mapping: Record<string, string> = {
    profile: profilePath(),
    goals: goalsPath(),
    plan: currentPlanPath(),
    rules: coachRulesPath(),
    notes: coachNotesPath(),
  }
  const filePath = mapping[target]
  if (!filePath) throw new Error(`Unknown target '${target}'. Choose from: ${Object.keys(mapping).join(", ")}`)
  return filePath
}

export function buildCli(argv = hideBin(process.argv)) {
  return yargs(argv)
    .scriptName("forge")
    .wrap(100)
    .help("help")
    .alias("help", "h")
    .version("0.2.0")
    .command(
      "tui",
      "Launch the full-screen OpenTUI interface",
      () => {},
      async () => {
        await launchTui()
      },
    )
    .command<{ force: boolean }>(
      "init",
      "Initialize Forge and create your coaching profile",
      (cmd) => cmd.option("force", { type: "boolean", default: false }),
      async (argv: { force: boolean }) => {
        const prompt = new PromptSession()
        try {
          const name = await prompt.ask("Your first name", "Vatsal")
          const age = await prompt.askInt("Age", 25, 13, 99)
          const sex = await prompt.ask("Biological sex (male/female/other)", "male")
          const heightCm = await prompt.askFloat("Height (cm)", 175)
          const weightKg = await prompt.askFloat("Current body weight (kg)", 75)
          const timezone = await prompt.ask("Timezone", "Asia/Kolkata")
          const primaryGoal = (await prompt.ask(`Primary goal (${goals.join("/")})`, "muscle_gain")) as (typeof goals)[number]
          const timeHorizonWeeks = await prompt.askInt("Time horizon (weeks)", 16, 4, 52)
          const trainingLevel = (await prompt.ask(`Training level (${trainingLevels.join("/")})`, "intermediate")) as (typeof trainingLevels)[number]
          const daysPerWeek = await prompt.askInt("Training days per week", 4, 1, 7)
          const sessionLength = await prompt.askInt("Target session length (minutes)", 60, 20, 180)
          const minSession = await prompt.askInt("Minimum fallback session length (minutes)", 30, 10, 90)
          const equipment = (await prompt.ask("Available equipment (comma-separated)", "barbell, dumbbells, machines, cables, cardio"))
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean)
          const hasInjury = await prompt.confirm("Any current injuries or pain patterns?", false)
          const injuries = hasInjury ? await prompt.ask("Describe current injuries or pain patterns", "none") : "none"
          const avoidedMovements = hasInjury ? await prompt.ask("Movements to avoid", "none") : "none"
          const nutritionMode = (await prompt.ask(`Nutrition mode (${nutritionModes.join("/")})`, "calories_macros")) as (typeof nutritionModes)[number]
          const calorieTarget = nutritionMode === "none" ? 0 : await prompt.askInt("Daily calorie target (0 = coach estimate)", 0, 0, 10000)
          const proteinTarget = nutritionMode === "none" ? 0 : await prompt.askInt("Daily protein target (g, 0 = coach estimate)", 0, 0, 600)
          const coachingStyle = (await prompt.ask(`Coaching style (${coachingStyles.join("/")})`, "mixed")) as (typeof coachingStyles)[number]
          const confirmed = await prompt.confirm("Create profile with these settings?", true)
          if (!confirmed) {
            console.log("Setup cancelled.")
            return
          }
          const output = await runInitialize(
            {
              name,
              age,
              sex,
              height_cm: heightCm,
              weight_kg: weightKg,
              timezone,
              primary_goal: primaryGoal,
              time_horizon_weeks: timeHorizonWeeks,
              training_level: trainingLevel,
              days_per_week: daysPerWeek,
              session_length: sessionLength,
              min_session: minSession,
              equipment,
              injuries,
              avoided_movements: avoidedMovements,
              nutrition_mode: nutritionMode,
              calorie_target: calorieTarget,
              protein_target: proteinTarget,
              coaching_style: coachingStyle,
            },
            Boolean(argv.force),
          )
          console.log(output)
        } finally {
          prompt.close()
        }
      },
    )
    .command<{ paste?: string }>(
      "checkin",
      "Daily check-in",
      (cmd) => cmd.option("paste", { type: "string" }),
      async (argv: { paste?: string }) => {
        if (argv.paste) {
          console.log(await runCheckinFromNote(String(argv.paste)))
          return
        }
        const prompt = new PromptSession()
        try {
          const weightKg = await prompt.askOptionalFloat("Body weight (kg)")
          const sleepHours = await prompt.askFloat("Sleep last night (hours)", 7)
          const sleepQuality = await prompt.askInt("Sleep quality (1-10)", 7, 1, 10)
          const energy = await prompt.askInt("Energy level (1-10)", 7, 1, 10)
          const stress = await prompt.askInt("Stress level (1-10)", 3, 1, 10)
          const motivation = await prompt.askInt("Motivation to train (1-10)", 7, 1, 10)
          const sorenessText = await prompt.ask("Soreness by region (e.g. quads:7, back:3)", "")
          const soreness = sorenessText
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean)
            .flatMap((item) => {
              const [region, rawLevel] = item.split(":")
              const level = Number.parseInt((rawLevel ?? "").trim(), 10)
              if (!region || Number.isNaN(level)) return []
              return [{ region: region.trim(), level }]
            })
          const painFlag = await prompt.confirm("Any pain (not just soreness)?", false)
          const painDescription = painFlag ? await prompt.ask("Describe the pain", "") : ""
          const availableTime = await prompt.askInt("Available training time today (minutes)", 60, 0, 300)
          const steps = await prompt.askOptionalInt("Steps yesterday")
          const adherence = await prompt.askOptionalInt("Nutrition adherence yesterday (1-10)")
          const note = await prompt.ask("Free note", "")

          const today = new Date().toISOString().slice(0, 10)
          const checkin: CheckIn = {
            date: today,
            weight_kg: weightKg,
            sleep_hours: sleepHours,
            sleep_quality: sleepQuality,
            energy,
            stress,
            soreness,
            max_soreness: soreness.length > 0 ? Math.max(...soreness.map((item) => item.level)) : 0,
            pain_flag: painFlag,
            pain_description: painDescription,
            motivation,
            available_time_min: availableTime,
            schedule_constraints: "",
            steps_yesterday: steps,
            nutrition_adherence: adherence,
            note,
          }
          console.log(await runCheckin(checkin))
        } finally {
          prompt.close()
        }
      },
    )
    .command<{ assumeGreen: boolean }>(
      "today",
      "Generate today's adapted workout",
      (cmd) => cmd.option("assume-green", { type: "boolean", default: false }),
      async (argv: { assumeGreen: boolean }) => {
        console.log(await generateTodayPlan(Boolean(argv.assumeGreen)))
      },
    )
    .command<{ kind: "workout" | "nutrition"; paste?: string; date?: string }>(
      "log <kind>",
      "Log workout or nutrition data",
      (cmd) =>
        cmd
          .positional("kind", { type: "string", choices: ["workout", "nutrition"] as const })
          .option("paste", { type: "string" })
          .option("date", { type: "string" }),
      async (argv: { kind: "workout" | "nutrition"; paste?: string; date?: string }) => {
        const kind = String(argv.kind)
        const dateIso = typeof argv.date === "string" && argv.date ? argv.date : new Date().toISOString().slice(0, 10)
        const prompt = new PromptSession()
        try {
          if (kind === "workout") {
            const note = typeof argv.paste === "string" && argv.paste ? argv.paste : await prompt.ask("Paste your workout note")
            console.log(await runWorkoutFromNote(note, dateIso))
            return
          }

          const calories = await prompt.askOptionalInt("Calories (kcal)")
          const protein = await prompt.askOptionalFloat("Protein (g)")
          const carbs = await prompt.askOptionalFloat("Carbs (g)")
          const fats = await prompt.askOptionalFloat("Fats (g)")
          const water = await prompt.askOptionalFloat("Water (L)")
          const meals = (await prompt.askOptionalInt("Number of meals")) ?? 0
          const adherence = await prompt.askOptionalInt("Adherence score (1-10)")
          const note = await prompt.ask("Note", "")
          const entry: NutritionLog = {
            date: dateIso,
            calories: calories ?? undefined,
            protein_g: protein ?? undefined,
            carbs_g: carbs ?? undefined,
            fats_g: fats ?? undefined,
            water_l: water ?? undefined,
            meals,
            adherence: adherence ?? undefined,
            note,
          }
          console.log(await runNutritionLog(entry))
        } finally {
          prompt.close()
        }
      },
    )
    .command<{ period: "week"; apply: boolean }>(
      "review <period>",
      "Run a weekly review",
      (cmd) =>
        cmd
          .positional("period", { type: "string", choices: ["week"] as const })
          .option("apply", { type: "boolean", default: true }),
      async (argv: { period: "week"; apply: boolean }) => {
        if (argv.period !== "week") throw new Error("Only 'week' is supported.")
        console.log(await runReviewWeek(Boolean(argv.apply)))
      },
    )
    .command("status", "Show current status", () => {}, async () => console.log(await runStatus()))
    .command("doctor", "Validate setup and data integrity", () => {}, async () => console.log(await runDoctor()))
    .command<{ question: string; fullContext: boolean }>(
      "ask <question>",
      "Ask the AI coach a free-form question",
      (cmd) =>
        cmd
          .positional("question", { type: "string" })
          .option("full-context", { type: "boolean", default: false }),
      async (argv: { question: string; fullContext: boolean }) => {
        console.log(await runAsk(String(argv.question), Boolean(argv.fullContext)))
      },
    )
    .command<{ period: "next-week"; apply: boolean }>(
      "plan <period>",
      "Preview or generate next week's schedule",
      (cmd) =>
        cmd
          .positional("period", { type: "string", choices: ["next-week"] as const })
          .option("apply", { type: "boolean", default: false }),
      async (argv: { period: "next-week"; apply: boolean }) => {
        if (argv.period !== "next-week") throw new Error("Only 'next-week' is supported.")
        console.log(await runPlanNextWeek(Boolean(argv.apply)))
      },
    )
    .command<{ target: string }>(
      "edit <target>",
      "Open a memory file in your editor",
      (cmd) => cmd.positional("target", { type: "string", choices: ["profile", "goals", "plan", "rules", "notes"] as const }),
      async (argv: { target: string }) => {
        const editor = process.env.VISUAL || process.env.EDITOR || "nano"
        const child = spawn(editor, [filePathForTarget(String(argv.target))], { stdio: "inherit" })
        await new Promise<void>((resolve, reject) => {
          child.on("exit", (code) => {
            if (code && code !== 0) reject(new Error(`Editor exited with code ${code}`))
            else resolve()
          })
        })
      },
    )
    .command<{ query?: string; category?: string; muscle?: string }>(
      "exercises search [query]",
      "Search the exercise library",
      (cmd) =>
        cmd
          .positional("query", { type: "string", default: "" })
          .option("category", { type: "string", default: "" })
          .option("muscle", { type: "string", default: "" }),
      async (argv: { query?: string; category?: string; muscle?: string }) => {
        console.log(await runExercisesSearch(String(argv.query ?? ""), String(argv.category ?? ""), String(argv.muscle ?? "")))
      },
    )
    .command<{ shell: string }>(
      "completion <shell>",
      "Generate shell completion script (bash, zsh, or fish)",
      (cmd) => cmd.positional("shell", { type: "string", choices: ["bash", "zsh", "fish"] as const }),
      async (argv: { shell: string }) => {
        switch (argv.shell) {
          case "bash":
            console.log(generateBashCompletion())
            break
          case "zsh":
            console.log(generateZshCompletion())
            break
          case "fish":
            console.log(generateFishCompletion())
            break
          default:
            throw new Error(`Unknown shell: ${argv.shell}. Choose from: bash, zsh, fish`)
        }
      },
    )
    .command<{ shell?: string }>(
      "install-completions",
      "Install shell completions for your current shell (bash, zsh, or fish)",
      (cmd) => cmd.option("shell", { type: "string", choices: ["bash", "zsh", "fish"] as const, description: "Target shell (auto-detected if omitted)" }),
      async (argv: { shell?: string }) => {
        console.log(await installCompletions(argv.shell))
      },
    )
    .strict()
}

export async function main() {
  const args = hideBin(process.argv)
  if (args.length === 0) {
    await launchTui()
    return
  }
  await buildCli(args).parse()
}

if (import.meta.main) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  })
}
