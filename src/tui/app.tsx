/** @jsxImportSource @opentui/solid */

import { createCliRenderer, type CliRenderer } from "@opentui/core"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { KeymapProvider, useBindings } from "@opentui/keymap/solid"
import { render } from "@opentui/solid"
import { For, Match, Show, Switch, createEffect, createMemo, createSignal, onMount } from "solid-js"
import { createStore } from "solid-js/store"

import { coachNotesPath, coachRulesPath, currentPlanPath, forgeDir, goalsPath, loadSettings, profilePath } from "../lib/storage.ts"
import type { InitValues } from "../lib/setup.ts"
import type { NutritionLog } from "../lib/types.ts"
import { coachingStyles, goals, nutritionModes, trainingLevels } from "../lib/types.ts"
import {
  generateTodayPlan,
  loadFilePreview,
  runAsk,
  runCheckinFromNote,
  runDoctor,
  runExercisesSearch,
  runInitialize,
  runNutritionLog,
  runPlanNextWeek,
  runReviewWeek,
  runStatus,
  runWorkoutFromNote,
} from "../lib/workflows.ts"

type ScreenId =
  | "overview"
  | "init"
  | "checkin"
  | "today"
  | "workout"
  | "nutrition"
  | "ask"
  | "review"
  | "status"
  | "doctor"
  | "plan"
  | "exercises"
  | "files"

type FileTarget = "profile" | "goals" | "plan" | "rules" | "notes"

type HistoryEntry = {
  id: string
  title: string
  kind: "result" | "error" | "info"
  body: string
  timestamp: string
}

const screens: Array<{ id: ScreenId; title: string; shortcut: string; hint: string }> = [
  { id: "overview", title: "Overview", shortcut: "ctrl+o", hint: "Snapshot of current readiness, logs, and next action." },
  { id: "init", title: "Init", shortcut: "ctrl+i", hint: "Create or rewrite your Forge profile from a template." },
  { id: "checkin", title: "Check-in", shortcut: "ctrl+c", hint: "Paste a natural-language daily check-in note." },
  { id: "today", title: "Today", shortcut: "ctrl+t", hint: "Generate today's adapted training session." },
  { id: "workout", title: "Workout", shortcut: "ctrl+w", hint: "Paste your completed workout log for parsing and progression." },
  { id: "nutrition", title: "Nutrition", shortcut: "ctrl+n", hint: "Enter calorie/macronutrient data and log it." },
  { id: "ask", title: "Ask", shortcut: "ctrl+a", hint: "Ask the coach a question with focused or full context." },
  { id: "review", title: "Review", shortcut: "ctrl+r", hint: "Generate the weekly review and optionally apply plan updates." },
  { id: "status", title: "Status", shortcut: "ctrl+s", hint: "Refresh the deterministic status summary." },
  { id: "doctor", title: "Doctor", shortcut: "ctrl+d", hint: "Validate setup, files, and environment health." },
  { id: "plan", title: "Plan", shortcut: "ctrl+p", hint: "Generate next week's schedule preview or append it to the plan." },
  { id: "exercises", title: "Exercises", shortcut: "ctrl+e", hint: "Search the bundled exercise library." },
  { id: "files", title: "Files", shortcut: "ctrl+f", hint: "Preview profile, goals, plan, rules, and notes files." },
]

const defaultDrafts: Record<ScreenId, string> = {
  overview: "",
  init: [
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
  ].join("\n"),
  checkin: ["Weight 75kg", "Sleep 7.5h", "Energy 7/10", "Stress 3/10", "Soreness quads 4/10", "Motivation 8/10", "Available time 60 min"].join("\n"),
  today: "",
  workout: ["Bench press 3x8 @ 70kg rpe 8", "Row 3x10 @ 55kg rpe 7", "Squat 3x6 @ 100kg rpe 8", "Session duration 65 min"].join("\n"),
  nutrition: ["date: today", "calories: 2200", "protein_g: 170", "carbs_g: 220", "fats_g: 65", "water_l: 3", "meals: 4", "adherence: 8", "note: solid day"].join("\n"),
  ask: "How should I adjust this week if sleep keeps dropping below 6 hours?",
  review: "",
  status: "",
  doctor: "",
  plan: "",
  exercises: "incline dumbbell press",
  files: "profile",
}

function nowLabel(): string {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
}

function normalizeFileTarget(value: string): FileTarget {
  const normalized = value.trim().toLowerCase()
  if (normalized === "profile" || normalized === "goals" || normalized === "plan" || normalized === "rules" || normalized === "notes") {
    return normalized
  }
  return "profile"
}

function parseKeyValueDraft(draft: string): Record<string, string> {
  return Object.fromEntries(
    draft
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

function parseInitDraft(draft: string): { values: InitValues; force: boolean } {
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

function parseNutritionDraft(draft: string): NutritionLog {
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

function clearDraftFor(screen: ScreenId): string {
  return defaultDrafts[screen]
}

function helpText(screen: ScreenId, options: { askFullContext: boolean; reviewApply: boolean; planApply: boolean }): string {
  switch (screen) {
    case "init":
      return [
        "Edit the profile template, then press ctrl+enter.",
        "Set force: true if you want to overwrite existing memory files.",
        "",
        "Memory files:",
        `- ${profilePath()}`,
        `- ${goalsPath()}`,
        `- ${currentPlanPath()}`,
        `- ${coachRulesPath()}`,
        `- ${coachNotesPath()}`,
      ].join("\n")
    case "checkin":
      return "Paste a natural-language daily note. Forge will parse it, score readiness, save the check-in, and write the daily markdown log."
    case "today":
      return "Runs the adaptive planner against your current memory, readiness, and recent logs."
    case "workout":
      return "Paste a freeform workout log. Forge parses the sets, writes the markdown log, and updates progression history."
    case "nutrition":
      return "Structured key:value input. Supported keys: date, calories, protein_g, carbs_g, fats_g, water_l, meals, adherence, note."
    case "ask":
      return `Ask a question. Full context is currently ${options.askFullContext ? "ON" : "OFF"}; toggle it with alt+f.`
    case "review":
      return `Generates the weekly review. Apply plan updates is ${options.reviewApply ? "ON" : "OFF"}; toggle with alt+u.`
    case "status":
      return "Refresh the deterministic status summary from today's readiness, completion, and weight trend state."
    case "doctor":
      return "Checks whether Forge is initialized, the environment is configured, and key files/directories exist."
    case "plan":
      return `Generates next week's schedule. Append into current-plan.md is ${options.planApply ? "ON" : "OFF"}; toggle with alt+u.`
    case "exercises":
      return "Search by query string. Category and muscle filters remain available from the CLI."
    case "files":
      return "Type one of: profile, goals, plan, rules, notes. Run to refresh the preview pane."
    default:
      return [
        "Global keys:",
        "- ctrl+enter run current workflow",
        "- alt+j / alt+k next and previous screen",
        "- ctrl+l reset current draft",
        "- ctrl+q quit",
      ].join("\n")
  }
}

function historyTitle(screen: ScreenId): string {
  return `${screen.toUpperCase()} @ ${nowLabel()}`
}

function ForgeApp(props: { renderer: CliRenderer }) {
  const [screenIndex, setScreenIndex] = createSignal(0)
  const [history, setHistory] = createSignal<HistoryEntry[]>([
    {
      id: crypto.randomUUID(),
      title: "Forge TUI ready",
      kind: "info",
      body: "OpenTUI session started. Use the sidebar or hotkeys to run a workflow.",
      timestamp: nowLabel(),
    },
  ])
  const [drafts, setDrafts] = createStore(defaultDrafts)
  const [options, setOptions] = createStore({
    askFullContext: false,
    reviewApply: true,
    planApply: false,
  })
  const [meta, setMeta] = createStore({
    initialized: false,
    running: false,
    statusSummary: "Loading status...",
    sidePreview: "Loading...",
  })

  const activeScreen = createMemo(() => screens[screenIndex()] ?? screens[0]!)

  const appendHistory = (kind: HistoryEntry["kind"], title: string, body: string) => {
    setHistory((entries) => [
      ...entries,
      {
        id: crypto.randomUUID(),
        kind,
        title,
        body,
        timestamp: nowLabel(),
      },
    ])
  }

  const refreshMeta = async () => {
    const settings = await loadSettings()
    setMeta("initialized", Boolean(settings?.initialized))
    setMeta("statusSummary", await runStatus())
    setMeta("sidePreview", await loadFilePreview(normalizeFileTarget(drafts.files)))
  }

  const moveScreen = (delta: number) => {
    const next = (screenIndex() + delta + screens.length) % screens.length
    setScreenIndex(next)
  }

  const jumpTo = (screen: ScreenId) => {
    const index = screens.findIndex((item) => item.id === screen)
    if (index >= 0) setScreenIndex(index)
  }

  const executeCurrent = async () => {
    const screen = activeScreen().id
    setMeta("running", true)
    try {
      let output = ""
      switch (screen) {
        case "overview":
        case "status":
          output = await runStatus()
          break
        case "init": {
          const parsed = parseInitDraft(drafts.init)
          output = await runInitialize(parsed.values, parsed.force)
          break
        }
        case "checkin":
          output = await runCheckinFromNote(drafts.checkin.trim())
          break
        case "today":
          output = await generateTodayPlan(false)
          break
        case "workout":
          output = await runWorkoutFromNote(drafts.workout.trim())
          break
        case "nutrition":
          output = await runNutritionLog(parseNutritionDraft(drafts.nutrition))
          break
        case "ask":
          output = await runAsk(drafts.ask.trim(), options.askFullContext)
          break
        case "review":
          output = await runReviewWeek(options.reviewApply)
          break
        case "doctor":
          output = await runDoctor()
          break
        case "plan":
          output = await runPlanNextWeek(options.planApply)
          break
        case "exercises":
          output = await runExercisesSearch(drafts.exercises.trim(), "", "")
          break
        case "files": {
          const target = normalizeFileTarget(drafts.files)
          setDrafts("files", target)
          output = await loadFilePreview(target)
          break
        }
      }
      appendHistory("result", historyTitle(screen), output)
      await refreshMeta()
    } catch (error) {
      appendHistory("error", historyTitle(screen), error instanceof Error ? error.message : String(error))
    } finally {
      setMeta("running", false)
    }
  }

  createEffect(() => {
    const target = normalizeFileTarget(drafts.files)
    void loadFilePreview(target).then((preview) => {
      setMeta("sidePreview", preview)
    })
  })

  onMount(() => {
    void refreshMeta()
    void loadSettings().then((settings) => {
      if (!settings?.initialized) jumpTo("init")
    })
  })

  useBindings(() => ({
    priority: 20,
    bindings: [
      { key: "ctrl+q", cmd: () => props.renderer.destroy() },
      { key: "alt+j", cmd: () => moveScreen(1) },
      { key: "alt+k", cmd: () => moveScreen(-1) },
      { key: "ctrl+enter", cmd: () => void executeCurrent() },
      { key: "ctrl+l", cmd: () => setDrafts(activeScreen().id, clearDraftFor(activeScreen().id)) },
      { key: "ctrl+o", cmd: () => jumpTo("overview") },
      { key: "ctrl+i", cmd: () => jumpTo("init") },
      { key: "ctrl+c", cmd: () => jumpTo("checkin") },
      { key: "ctrl+t", cmd: () => jumpTo("today") },
      { key: "ctrl+w", cmd: () => jumpTo("workout") },
      { key: "ctrl+n", cmd: () => jumpTo("nutrition") },
      { key: "ctrl+a", cmd: () => jumpTo("ask") },
      { key: "ctrl+r", cmd: () => jumpTo("review") },
      { key: "ctrl+s", cmd: () => jumpTo("status") },
      { key: "ctrl+d", cmd: () => jumpTo("doctor") },
      { key: "ctrl+p", cmd: () => jumpTo("plan") },
      { key: "ctrl+e", cmd: () => jumpTo("exercises") },
      { key: "ctrl+f", cmd: () => jumpTo("files") },
      {
        key: "alt+f",
        cmd: () => {
          if (activeScreen().id === "ask") setOptions("askFullContext", (value) => !value)
        },
      },
      {
        key: "alt+u",
        cmd: () => {
          if (activeScreen().id === "review") setOptions("reviewApply", (value) => !value)
          if (activeScreen().id === "plan") setOptions("planApply", (value) => !value)
        },
      },
    ],
  }))

  return (
    <box width="100%" height="100%" flexDirection="column" backgroundColor="black">
      <box height={3} border borderStyle="single" paddingX={1} alignItems="center" justifyContent="space-between">
        <text fg="cyan">Forge - AI fitness trainer harness</text>
        <text fg={meta.running ? "yellow" : "green"}>
          {meta.running ? "RUNNING" : "READY"} | {meta.initialized ? "initialized" : "not initialized"} | {forgeDir()}
        </text>
      </box>

      <box flexGrow={1} flexDirection="row">
        <box width={24} border borderStyle="single" padding={1} flexDirection="column" title="Modes">
          <For each={screens}>
            {(screen, index) => (
              <box
                height={2}
                marginBottom={index() === screens.length - 1 ? 0 : 1}
                backgroundColor={activeScreen().id === screen.id ? "blue" : "black"}
              >
                <text fg={activeScreen().id === screen.id ? "white" : "gray"}>
                  {activeScreen().id === screen.id ? "> " : "  "}
                  {screen.title.padEnd(10, " ")}
                  {screen.shortcut}
                </text>
              </box>
            )}
          </For>
        </box>

        <box flexGrow={1} flexDirection="column">
          <box flexGrow={1} border borderStyle="single" title="Session">
            <scrollbox width="100%" height="100%" padding={1} stickyScroll stickyStart="bottom">
              <Show
                when={history().length > 0}
                fallback={
                  <text fg="gray">No outputs yet. Pick a mode and press ctrl+enter.</text>
                }
              >
                <For each={history()}>
                  {(entry) => (
                    <box flexDirection="column" marginBottom={1}>
                      <text fg={entry.kind === "error" ? "red" : entry.kind === "info" ? "cyan" : "green"}>
                        [{entry.timestamp}] {entry.title}
                      </text>
                      <text wrapMode="word">{entry.body}</text>
                    </box>
                  )}
                </For>
              </Show>
            </scrollbox>
          </box>

          <box height={16} border borderStyle="single" title={activeScreen().title} padding={1} flexDirection="column">
            <text fg="yellow">{activeScreen().hint}</text>
            <text fg="gray">Run: ctrl+enter | Reset draft: ctrl+l | Toggle options: alt+f / alt+u | Quit: ctrl+q</text>
            <box flexGrow={1} marginTop={1}>
              <Switch>
                <Match when={activeScreen().id === "init"}>
                  <textarea
                    width="100%"
                    height="100%"
                    initialValue={drafts.init}
                    placeholder="key: value"
                    focused
                    onContentChange={(value: unknown) => setDrafts("init", String(value))}
                  />
                </Match>
                <Match when={activeScreen().id === "checkin"}>
                  <textarea
                    width="100%"
                    height="100%"
                    initialValue={drafts.checkin}
                    placeholder="Paste your check-in note..."
                    focused
                    onContentChange={(value: unknown) => setDrafts("checkin", String(value))}
                  />
                </Match>
                <Match when={activeScreen().id === "workout"}>
                  <textarea
                    width="100%"
                    height="100%"
                    initialValue={drafts.workout}
                    placeholder="Paste your workout log..."
                    focused
                    onContentChange={(value: unknown) => setDrafts("workout", String(value))}
                  />
                </Match>
                <Match when={activeScreen().id === "nutrition"}>
                  <textarea
                    width="100%"
                    height="100%"
                    initialValue={drafts.nutrition}
                    placeholder="date: today"
                    focused
                    onContentChange={(value: unknown) => setDrafts("nutrition", String(value))}
                  />
                </Match>
                <Match when={activeScreen().id === "ask"}>
                  <textarea
                    width="100%"
                    height="100%"
                    initialValue={drafts.ask}
                    placeholder="Ask the coach..."
                    focused
                    onContentChange={(value: unknown) => setDrafts("ask", String(value))}
                  />
                </Match>
                <Match when={activeScreen().id === "exercises"}>
                  <input value={drafts.exercises} placeholder="exercise query" focused onInput={(value: string) => setDrafts("exercises", value)} />
                </Match>
                <Match when={activeScreen().id === "files"}>
                  <input value={drafts.files} placeholder="profile | goals | plan | rules | notes" focused onInput={(value: string) => setDrafts("files", value)} />
                </Match>
                <Match when={true}>
                  <text wrapMode="word">{helpText(activeScreen().id, options)}</text>
                </Match>
              </Switch>
            </box>
          </box>
        </box>

        <box width={34} border borderStyle="single" padding={1} flexDirection="column" title="Context">
          <text fg="cyan">Status snapshot</text>
          <text wrapMode="word">{meta.statusSummary}</text>
          <box height={1} />
          <text fg="cyan">{activeScreen().id === "files" ? "File preview" : "Mode help"}</text>
          <scrollbox flexGrow={1} stickyScroll stickyStart="top">
            <text wrapMode="word">{activeScreen().id === "files" ? meta.sidePreview : helpText(activeScreen().id, options)}</text>
          </scrollbox>
        </box>
      </box>
    </box>
  )
}

export async function runTui(): Promise<void> {
  const renderer = await createCliRenderer({
    exitOnCtrlC: false,
    screenMode: "alternate-screen",
    clearOnShutdown: true,
    useMouse: true,
    autoFocus: true,
  })
  const keymap = createDefaultOpenTuiKeymap(renderer)

  await render(
    () => (
      <KeymapProvider keymap={keymap}>
        <ForgeApp renderer={renderer} />
      </KeymapProvider>
    ),
    renderer,
  )

  await new Promise<void>((resolve) => {
    renderer.on("destroy", () => resolve())
  })
}
