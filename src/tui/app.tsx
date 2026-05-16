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
    previewTitle: "Commands",
    previewBody: slashCommandsHelp(false),
    lastCommand: "ask",
  })

  const sessionStartedAt = new Date().toISOString()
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
        setMeta("previewTitle", "Commands")
        setMeta("previewBody", help)
        appendTurn("assistant", "Slash commands", help)
        applyPrompt("")
        return
      }

      if (parsed.command === "context") {
        const body = parsed.body.trim().toLowerCase()
        if (looksLikeEnabled(body)) setPrefs("askFullContext", true)
        else if (looksLikeDisabled(body)) setPrefs("askFullContext", false)
        const message = `Ask context is now ${prefs.askFullContext ? "FULL" : "BRIEF"}.`
        setMeta("previewTitle", "Commands")
        setMeta("previewBody", slashCommandsHelp(prefs.askFullContext))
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
      height={compact ? 5 : 6}
      width={compact ? 72 : "100%"}
      border
      borderStyle="single"
      paddingX={1}
      paddingTop={1}
      marginTop={compact ? 0 : 1}
    >
      <box flexDirection="column" width="100%">
        <text fg="gray">
          {meta.running ? "Running..." : "Ready"} · Enter send · ctrl+p slash commands · ctrl+l clear · ctrl+q quit
        </text>
        <input
          ref={(editor) => {
            promptInput = editor
          }}
          width="100%"
          value={prompt()}
          focused
          placeholder="/status, /today, /checkin, /workout, /nutrition, or ask anything"
          onInput={(value) => setPrompt(value)}
          onSubmit={() => {
            void runShell()
          }}
        />
        <text fg="gray">Build · Forge Bun shell · {prefs.askFullContext ? "full context" : "brief context"}</text>
      </box>
    </box>
  )

  return (
    <box width="100%" height="100%" flexDirection="row" backgroundColor="black">
      <box flexGrow={1} flexDirection="column" paddingX={1} paddingY={1}>
        <Show
          when={!showEmptyState()}
          fallback={
            <box flexGrow={1} justifyContent="center" alignItems="center">
              <box flexDirection="column" alignItems="center" width="100%">
                <ascii_font text="forge" font="block" color={["#7a7a7a", "#d8d8d8"]} />
                <box height={1} />
                {renderComposer(true)}
                <box height={1} />
                <text fg="gray">tab agents   ctrl+p commands</text>
                <box height={2} />
                <text fg="yellow">Tip</text>
                <text fg="gray">Start with /help, /status, /today, or just ask a question.</text>
              </box>
            </box>
          }
        >
          <scrollbox flexGrow={1} stickyScroll stickyStart="bottom" paddingRight={1}>
            <For each={turns()}>
              {(turn) => (
                <box flexDirection="column" marginBottom={1}>
                  <text fg={turn.role === "user" ? "brightBlue" : turn.role === "assistant" ? "white" : turn.role === "error" ? "red" : "yellow"}>
                    {turn.role === "user" ? ">" : turn.role === "assistant" ? "Forge" : turn.role === "error" ? "Error" : "Info"} · {turn.title} · {turn.timestamp}
                  </text>
                  <text wrapMode="word" fg={turn.role === "info" ? "gray" : "white"}>
                    {turn.body}
                  </text>
                </box>
              )}
            </For>
          </scrollbox>
          {renderComposer(false)}
        </Show>

        <box height={1} justifyContent="space-between" paddingX={1}>
          <text fg="gray">{shortenPath(process.cwd())}</text>
          <text fg="gray">{transcriptCount()} entries · ask context {prefs.askFullContext ? "full" : "brief"}</text>
        </box>
      </box>

      <box width={40} border borderStyle="single" padding={1} flexDirection="column">
        <text fg="white">New session - {sessionStartedAt}</text>
        <text fg="gray">{meta.initialized ? "initialized" : "not initialized"}</text>
        <box height={1} />
        <text fg="white">Context</text>
        <text fg="gray">Forge dir: {shortenPath(forgeDir())}</text>
        <text fg="gray">CWD: {shortenPath(process.cwd())}</text>
        <text fg="gray">Last command: {meta.lastCommand}</text>
        <box height={1} />
        <text fg="white">Status</text>
        <text wrapMode="word" fg="gray">
          {meta.statusSummary}
        </text>
        <box height={1} />
        <text fg="white">{meta.previewTitle}</text>
        <scrollbox flexGrow={1} stickyScroll stickyStart="top">
          <text wrapMode="word" fg="gray">
            {meta.previewBody}
          </text>
        </scrollbox>
        <box height={1} />
        <text fg="gray">Forge 0.2.0</text>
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
