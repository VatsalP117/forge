import type { ReadinessStatus } from "./types.ts"
import { StateManager } from "./state-manager.ts"

export interface OutcomeRecord {
  date: string
  readiness_status: ReadinessStatus | "unknown"
  outcome: "completed" | "modified" | "skipped"
  progressions: number
  regressions: number
  warnings: number
}

export class EvaluationHarness {
  constructor(private readonly state: StateManager) {}

  async recordOutcome(record: OutcomeRecord): Promise<void> {
    await this.state.recordRuntimeEvent({
      type: "outcome-recorded",
      ...record,
    })
    await this.state.transaction("record-outcome", async (tx) => {
      tx.appendJsonl(this.state.outcomesPath(), record, `Recorded ${record.outcome} outcome for ${record.date}`)
    })
  }

  async getMetrics(): Promise<{
    adherenceByReadiness: Record<string, number>
    readinessCompletionRate: number | null
    progressionRate: number | null
  }> {
    const outcomes = await this.state.readJsonl<OutcomeRecord>(this.state.outcomesPath())
    if (outcomes.length === 0) {
      return {
        adherenceByReadiness: {},
        readinessCompletionRate: null,
        progressionRate: null,
      }
    }

    const grouped: Record<string, { total: number; completed: number }> = {}
    let completed = 0
    let progressions = 0
    let regressions = 0

    for (const outcome of outcomes) {
      grouped[outcome.readiness_status] ??= { total: 0, completed: 0 }
      grouped[outcome.readiness_status]!.total += 1
      if (outcome.outcome === "completed") {
        grouped[outcome.readiness_status]!.completed += 1
        completed += 1
      }
      progressions += outcome.progressions
      regressions += outcome.regressions
    }

    const adherenceByReadiness = Object.fromEntries(
      Object.entries(grouped).map(([status, value]) => [status, Math.round((value.completed / value.total) * 100)]),
    )

    const attempts = progressions + regressions

    return {
      adherenceByReadiness,
      readinessCompletionRate: Math.round((completed / outcomes.length) * 100),
      progressionRate: attempts === 0 ? null : Math.round((progressions / attempts) * 100),
    }
  }
}
