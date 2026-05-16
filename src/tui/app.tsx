/** @jsxImportSource @opentui/solid */

import { createCliRenderer, type CliRenderer, type InputRenderable } from "@opentui/core"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { KeymapProvider, useBindings } from "@opentui/keymap/solid"
import { render } from "@opentui/solid"
import { For, Show, createMemo, createSignal, onMount } from "solid-js"
import { createStore } from "solid-js/store"

import { forgeDir, loadSettings } from "../lib/storage.ts"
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
import {
  compactCommandsPreview,
  commandTemplates,
  normalizeFileTarget,
  parseInitDraft,
  parseNutritionDraft,
  parsePromptInput,
  slashCommandsHelp,
} from "./commands.ts"

type Turn = {
  id: string
  role: "user" | "assistant" | "error" | "info"
  title: string
  body: string
  timestamp: string
}

function nowLabel(): string {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
}

function sessionLabel(): string {
  return new Date().toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function shortenPath(value: string): string {
  const home = process.env.HOME
  return home && value.startsWith(home) ? value.replace(home, "~") : value
}

function looksLikeEnabled(value: string): boolean {
  return /\b(full|on|true|1|yes|apply|append|write|green|assume-green)\b/i.test(value)
}

function looksLikeDisabled(value: string): boolean {
  return /\b(brief|off|false|0|no|preview|dry)\b/i.test(value)
}

function turnHeader(role: Turn["role"]): string {
  switch (role) {
    case "user":
      return "You"
    case "assistant":
      return "Forge"
    case "error":
      return "Error"
    case "info":
      return "Info"
  }
}

function turnBorder(role: Turn["role"]): string {
  switch (role) {
    case "user":
      return "#4f8cff"
    case "assistant":
      return "#3f3f46"
    case "error":
      return "#ef4444"
    case "info":
      return "#f59e0b"
  }
}

function turnMeta(turn: Turn): string {
  if ((turn.role === "user" || turn.role === "assistant") && turn.title === turnHeader(turn.role)) {
    return `${turnHeader(turn.role)} · ${turn.timestamp}`
  }
  return `${turnHeader(turn.role)} · ${turn.title} · ${turn.timestamp}`
}

function sessionSummary(startedAt: string, initialized: boolean, forgePath: string, cwd: string, lastCommand: string): string {
  return [
    `Started ${startedAt}`,
    initialized ? "initialized" : "not initialized",
    `Forge dir: ${forgePath}`,
    `CWD: ${cwd}`,
    `Last command: ${lastCommand}`,
  ].join("\n")
}

export function ForgeApp(props: { renderer: CliRenderer }) {
  let promptInput: InputRenderable | undefined

  const [prompt, setPrompt] = createSignal("")
  const [turns, setTurns] = createSignal<Turn[]>([])
  const [prefs, setPrefs] = createStore({
    askFullContext: false,
  })
  const [meta, setMeta] = createStore({
    initialized: false,
    running: false,
    statusSummary: "Loading...",
    previewTitle: "Quick commands",
    previewBody: compactCommandsPreview(false),
    lastCommand: "ask",
  })

  const sessionStartedAt = sessionLabel()
  const transcriptCount = createMemo(() => turns().length)
  const showEmptyState = createMemo(() => transcriptCount() === 0)

  const focusPromptSoon = () => {
    queueMicrotask(() => {
      try {
        promptInput?.focus()
      } catch {}
    })
  }

  const applyPrompt = (next: string) => {
    setPrompt(next)
    if (promptInput && promptInput.value !== next) {
      promptInput.value = next
    }
    focusPromptSoon()
  }

  const appendTurn = (role: Turn["role"], title: string, body: string) => {
    setTurns((entries) => [
      ...entries,
      {
        id: crypto.randomUUID(),
        role,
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
  }

  const runShell = async () => {
    const raw = (promptInput?.value ?? prompt()).trim()
    if (!raw) return

    appendTurn("user", "You", raw)
    setMeta("running", true)

    try {
      const parsed = parsePromptInput(raw)
      if (!parsed) return

      if (parsed.kind === "ask") {
        setMeta("lastCommand", "ask")
        const output = await runAsk(parsed.question, prefs.askFullContext)
        appendTurn("assistant", "Forge", output)
        applyPrompt("")
        await refreshMeta()
        return
      }

      setMeta("lastCommand", parsed.command)

      if (parsed.command === "clear") {
        setTurns([
          {
            id: crypto.randomUUID(),
            role: "info",
            title: "Transcript cleared",
            body: "Type /help for commands, or just ask a question.",
            timestamp: nowLabel(),
          },
        ])
        applyPrompt("")
        return
      }

      if (parsed.command === "help") {
        const help = slashCommandsHelp(prefs.askFullContext)
        setMeta("previewTitle", "Quick commands")
        setMeta("previewBody", compactCommandsPreview(prefs.askFullContext))
        appendTurn("assistant", "Slash commands", help)
        applyPrompt("")
        return
      }

      if (parsed.command === "context") {
        const body = parsed.body.trim().toLowerCase()
        if (looksLikeEnabled(body)) setPrefs("askFullContext", true)
        else if (looksLikeDisabled(body)) setPrefs("askFullContext", false)
        const message = `Ask context is now ${prefs.askFullContext ? "FULL" : "BRIEF"}.`
        setMeta("previewTitle", "Quick commands")
        setMeta("previewBody", compactCommandsPreview(prefs.askFullContext))
        appendTurn("assistant", "Context", message)
        applyPrompt("")
        return
      }

      let output = ""

      switch (parsed.command) {
        case "status":
          output = await runStatus()
          break
        case "today":
          output = await generateTodayPlan(looksLikeEnabled(parsed.body))
          break
        case "doctor":
          output = await runDoctor()
          break
        case "review":
          output = await runReviewWeek(!looksLikeDisabled(parsed.body))
          break
        case "plan":
          output = await runPlanNextWeek(looksLikeEnabled(parsed.body))
          break
        case "ask":
          if (!parsed.body.trim()) {
            output = "Usage: /ask How should I deload next week?"
          } else {
            output = await runAsk(parsed.body, prefs.askFullContext)
          }
          break
        case "checkin":
          if (!parsed.body.trim()) {
            output = `Usage:\n${commandTemplates.checkin}`
          } else {
            output = await runCheckinFromNote(parsed.body)
          }
          break
        case "workout":
          if (!parsed.body.trim()) {
            output = `Usage:\n${commandTemplates.workout}`
          } else {
            output = await runWorkoutFromNote(parsed.body)
          }
          break
        case "nutrition":
          if (!parsed.body.trim()) {
            output = `Usage:\n${commandTemplates.nutrition}`
          } else {
            output = await runNutritionLog(parseNutritionDraft(parsed.body))
          }
          break
        case "init":
          if (!parsed.body.trim()) {
            output = `Usage:\n${commandTemplates.init}`
          } else {
            const parsedInit = parseInitDraft(parsed.body)
            output = await runInitialize(parsedInit.values, parsedInit.force)
          }
          break
        case "exercises":
          if (!parsed.body.trim()) {
            output = "Usage: /exercises incline dumbbell press"
          } else {
            output = await runExercisesSearch(parsed.body, "", "")
          }
          break
        case "file": {
          const target = normalizeFileTarget(parsed.body || "plan")
          output = await loadFilePreview(target)
          setMeta("previewTitle", `File: ${target}`)
          setMeta("previewBody", output)
          break
        }
      }

      appendTurn("assistant", `/${parsed.command}`, output)
      applyPrompt("")
      await refreshMeta()
    } catch (error) {
      appendTurn("error", "Forge error", error instanceof Error ? error.message : String(error))
    } finally {
      setMeta("running", false)
      focusPromptSoon()
    }
  }

  onMount(() => {
    void refreshMeta()
    focusPromptSoon()
  })

  useBindings(() => ({
    priority: 20,
    bindings: [
      { key: "ctrl+q", cmd: () => props.renderer.destroy() },
      { key: "ctrl+enter", cmd: () => void runShell() },
      { key: "ctrl+l", cmd: () => applyPrompt("") },
      { key: "ctrl+k", cmd: () => setTurns([]) },
      {
        key: "ctrl+p",
        cmd: () => {
          if (!(promptInput?.value ?? prompt()).trim()) applyPrompt("/")
          else promptInput?.focus()
        },
      },
    ],
  }))

  const renderComposer = (compact = false) => (
    <box
      height={compact ? 4 : 5}
      width={compact ? 72 : "100%"}
      backgroundColor="#151515"
      border={["left"]}
      borderStyle="single"
      borderColor="#4f8cff"
      paddingX={2}
      paddingTop={compact ? 1 : 0}
      marginTop={compact ? 0 : 1}
    >
      <box flexDirection="column" width="100%">
        <Show when={!compact}>
          <text fg="gray">
            {meta.running ? "Running..." : "Ready"} · Enter send · ctrl+p commands · ctrl+l clear · ctrl+q quit
          </text>
        </Show>
        <input
          ref={(editor) => {
            promptInput = editor
          }}
          width="100%"
          value={prompt()}
          focused
          placeholder={compact ? 'Ask anything... "Fix broken tests"' : "/status, /today, /checkin, /workout, /nutrition, or ask anything"}
          onInput={(value) => setPrompt(value)}
          onSubmit={() => {
            void runShell()
          }}
        />
        <text fg="gray">Build · Forge Bun shell · {prefs.askFullContext ? "full context" : "brief context"}</text>
      </box>
    </box>
  )

  const renderTurn = (turn: Turn) => (
    <box
      flexDirection="column"
      marginBottom={1}
      backgroundColor="#101010"
      border={["left"]}
      borderStyle="single"
      borderColor={turnBorder(turn.role)}
      paddingLeft={1}
      paddingRight={1}
      paddingTop={1}
      paddingBottom={1}
    >
      <text fg={turn.role === "assistant" ? "white" : turn.role === "user" ? "#7fb0ff" : turn.role === "error" ? "#ff8b8b" : "#f6c46d"}>
        {turnMeta(turn)}
      </text>
      <box height={1} />
      <text wrapMode="word" fg={turn.role === "info" ? "#a1a1aa" : "#f5f5f5"}>
        {turn.body}
      </text>
    </box>
  )

  const renderRightRail = () => (
    <box width={46} backgroundColor="#111111" border={["left"]} borderStyle="single" borderColor="#27272a" padding={2} flexDirection="column">
      <box flexDirection="column" backgroundColor="#0b0b0c" padding={1} marginBottom={1}>
        <text fg="white">Session</text>
        <box height={1} />
        <text fg="#a1a1aa" wrapMode="word">
          {sessionSummary(sessionStartedAt, meta.initialized, shortenPath(forgeDir()), shortenPath(process.cwd()), meta.lastCommand)}
        </text>
      </box>

      <box flexDirection="column" backgroundColor="#0b0b0c" padding={1} marginBottom={1}>
        <text fg="white">Status</text>
        <box height={1} />
        <text wrapMode="word" fg="#a1a1aa">
          {meta.statusSummary}
        </text>
      </box>

      <box flexDirection="column" backgroundColor="#0b0b0c" padding={1} flexGrow={1}>
        <text fg="white">{meta.previewTitle}</text>
        <box height={1} />
        <scrollbox flexGrow={1} stickyScroll stickyStart="top">
          <text wrapMode="word" fg="#a1a1aa">
            {meta.previewBody}
          </text>
        </scrollbox>
      </box>
    </box>
  )

  return (
    <box width="100%" height="100%" flexDirection="column" backgroundColor="black">
      <Show
        when={!showEmptyState()}
        fallback={
          <box flexGrow={1} justifyContent="center" alignItems="center" paddingX={2}>
            <box flexDirection="column" alignItems="center" width="100%">
              <ascii_font text="forge" font="block" color={["#727272", "#ececec"]} />
              <box height={1} />
              {renderComposer(true)}
              <box height={1} />
              <box width={72} justifyContent="space-between">
                <text fg="#a1a1aa">tab agents</text>
                <text fg="#a1a1aa">ctrl+p commands</text>
              </box>
              <box height={2} />
              <box flexDirection="row">
                <text fg="#f6c46d">● Tip </text>
                <text fg="#d4d4d8">Start with /help, /status, /today, or just ask a question.</text>
              </box>
            </box>
          </box>
        }
      >
        <box flexGrow={1} flexDirection="row">
          <box flexGrow={1} justifyContent="center">
            <box width="100%" maxWidth={110} flexDirection="column" paddingX={2} paddingTop={1} paddingBottom={1}>
              <scrollbox flexGrow={1} stickyScroll stickyStart="bottom" paddingRight={1}>
                <For each={turns()}>{renderTurn}</For>
              </scrollbox>
              {renderComposer(false)}
            </box>
          </box>
          {renderRightRail()}
        </box>
      </Show>

      <box height={1} width="100%" paddingX={2} flexDirection="row">
        <box flexGrow={1}>
          <text fg="#71717a" truncate>
            {shortenPath(process.cwd())}
          </text>
        </box>
        <box width={12} justifyContent="flex-end">
          <text fg="#71717a">Forge 0.2.0</text>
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
