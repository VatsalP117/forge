import { readFile } from "node:fs/promises"
import { existsSync } from "node:fs"

import dotenv from "dotenv"
import OpenAI from "openai"

import { bundledPromptPath, defaultForgeDir, promptOverridePath } from "./storage.ts"

let envLoaded = false

function ensureEnvLoaded(): void {
  if (envLoaded) return
  dotenv.config({ quiet: true })
  dotenv.config({ path: `${defaultForgeDir()}/.env`, override: false, quiet: true })
  envLoaded = true
}

export function getBaseUrl(): string {
  ensureEnvLoaded()
  return process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1"
}

export function getModel(): string {
  ensureEnvLoaded()
  return process.env.OPENAI_MODEL ?? "gpt-4o"
}

export function isDeepSeek(): boolean {
  return getBaseUrl().toLowerCase().includes("deepseek.com")
}

export function getClient(): OpenAI {
  ensureEnvLoaded()
  return new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: getBaseUrl(),
  })
}

export async function loadPrompt(name: string): Promise<string> {
  const override = promptOverridePath(name)
  if (existsSync(override)) return readFile(override, "utf8")
  const bundled = bundledPromptPath(name)
  if (existsSync(bundled)) return readFile(bundled, "utf8")
  return ""
}

export async function chat(input: {
  system: string
  user: string
  model?: string
  temperature?: number
  maxTokens?: number
  thinking?: boolean
}): Promise<string> {
  const client = getClient()
  const request: Record<string, unknown> = {
    model: input.model ?? getModel(),
    messages: [
      { role: "system", content: input.system },
      { role: "user", content: input.user },
    ],
    max_tokens: input.maxTokens ?? 2048,
  }

  if (isDeepSeek()) {
    request.extra_body = {
      thinking: { type: input.thinking ? "enabled" : "disabled" },
    }
    if (input.thinking) request.reasoning_effort = "high"
    else request.temperature = input.temperature ?? 0.4
  } else {
    request.temperature = input.temperature ?? 0.4
  }

  const response = await client.chat.completions.create(request as never)
  return response.choices[0]?.message?.content ?? ""
}
