import { appendJsonl, coachNotesPath, currentPlanPath } from "./storage.ts"
import { StateManager } from "./state-manager.ts"
import type { MemoryPatchRequest } from "./validation.ts"

export interface AppliedMemoryPatch {
  target: "plan" | "notes"
  section: string
  mode: "replace" | "append"
  reason: string
}

export class MemoryAdapter {
  constructor(private readonly state: StateManager) {}

  async applyPatchRequest(request: MemoryPatchRequest): Promise<AppliedMemoryPatch[]> {
    const applied: AppliedMemoryPatch[] = []

    await this.state.transaction("memory-patches", async (tx) => {
      const docs = {
        plan: await this.state.readMarkdown(currentPlanPath()),
        notes: await this.state.readMarkdown(coachNotesPath()),
      }

      for (const patch of request.patches) {
        const current = docs[patch.target]
        const next = applySectionPatch(current, patch.section, patch.content, patch.mode)
        docs[patch.target] = next
        applied.push({
          target: patch.target,
          section: patch.section,
          mode: patch.mode,
          reason: patch.reason,
        })
      }

      tx.writeMarkdown(currentPlanPath(), docs.plan, request.summary)
      tx.writeMarkdown(coachNotesPath(), docs.notes, request.summary)
    })

    for (const patch of applied) {
      await appendJsonl(this.state.memoryHistoryPath(), {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        ...patch,
      })
    }

    return applied
  }

  async appendCoachObservation(title: string, body: string, reason: string): Promise<void> {
    await this.applyPatchRequest({
      summary: reason,
      patches: [
        {
          target: "notes",
          section: title,
          mode: "append",
          content: body,
          reason,
        },
      ],
    })
  }
}

function applySectionPatch(document: string, section: string, content: string, mode: "replace" | "append"): string {
  const normalized = document.trim()
  const heading = `## ${section}`
  const sectionPattern = new RegExp(`(^## ${escapeRegExp(section)}\\n[\\s\\S]*?)(?=\\n## |$)`, "m")
  const sectionBlock = `${heading}\n\n${content.trim()}\n`

  if (!normalized) return sectionBlock.trimEnd()

  if (!sectionPattern.test(normalized)) {
    return `${normalized}\n\n${sectionBlock}`.trimEnd()
  }

  if (mode === "replace") {
    return normalized.replace(sectionPattern, sectionBlock).trimEnd()
  }

  return normalized.replace(sectionPattern, (match) => `${match.trimEnd()}\n\n${content.trim()}\n`).trimEnd()
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}
