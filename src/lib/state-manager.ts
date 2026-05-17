import path from "node:path"

import {
  appendJsonl,
  buildContext,
  forgeDir,
  readJson,
  readJsonl,
  readMarkdown,
  writeJson,
  writeMarkdown,
} from "./storage.ts"

export interface PatchJournalEntry {
  transaction_id: string
  timestamp: string
  target: string
  operation: "write-json" | "append-jsonl" | "write-markdown"
  summary: string
}

type QueuedOperation =
  | { operation: "write-json"; target: string; value: unknown; summary: string }
  | { operation: "append-jsonl"; target: string; value: unknown; summary: string }
  | { operation: "write-markdown"; target: string; value: string; summary: string }

export class StateTransaction {
  readonly id = crypto.randomUUID()
  private readonly operations: QueuedOperation[] = []

  constructor(readonly label: string) {}

  writeJson(target: string, value: unknown, summary: string): void {
    this.operations.push({ operation: "write-json", target, value, summary })
  }

  appendJsonl(target: string, value: unknown, summary: string): void {
    this.operations.push({ operation: "append-jsonl", target, value, summary })
  }

  writeMarkdown(target: string, value: string, summary: string): void {
    this.operations.push({ operation: "write-markdown", target, value, summary })
  }

  getOperations(): QueuedOperation[] {
    return [...this.operations]
  }
}

export class StateManager {
  constructor(private readonly rootDir = forgeDir()) {}

  root(): string {
    return this.rootDir
  }

  async transaction<T>(label: string, work: (tx: StateTransaction) => Promise<T>): Promise<T> {
    const tx = new StateTransaction(label)
    const result = await work(tx)
    await this.commit(tx)
    return result
  }

  async readJson<T>(target: string, fallback: T): Promise<T> {
    return readJson<T>(target, fallback)
  }

  async readJsonl<T>(target: string): Promise<T[]> {
    return readJsonl<T>(target)
  }

  async readMarkdown(target: string): Promise<string> {
    return readMarkdown(target)
  }

  async buildContext(options?: Parameters<typeof buildContext>[0]): Promise<string> {
    return buildContext(options)
  }

  async recordRuntimeEvent(event: Record<string, unknown>): Promise<void> {
    await appendJsonl(this.runtimeEventsPath(), event)
  }

  patchJournalPath(): string {
    return path.join(this.rootDir, "data", "patch-journal.jsonl")
  }

  runtimeEventsPath(): string {
    return path.join(this.rootDir, "data", "runtime-events.jsonl")
  }

  memoryHistoryPath(): string {
    return path.join(this.rootDir, "data", "memory-history.jsonl")
  }

  outcomesPath(): string {
    return path.join(this.rootDir, "data", "outcomes.jsonl")
  }

  private async commit(tx: StateTransaction): Promise<void> {
    const operations = tx.getOperations()
    const timestamp = new Date().toISOString()

    for (const operation of operations) {
      switch (operation.operation) {
        case "write-json":
          await writeJson(operation.target, operation.value)
          break
        case "append-jsonl":
          await appendJsonl(operation.target, operation.value)
          break
        case "write-markdown":
          await writeMarkdown(operation.target, operation.value)
          break
      }
    }

    for (const operation of operations) {
      const journal: PatchJournalEntry = {
        transaction_id: tx.id,
        timestamp,
        target: path.relative(this.rootDir, operation.target),
        operation: operation.operation,
        summary: operation.summary,
      }
      await appendJsonl(this.patchJournalPath(), journal)
    }
  }
}
