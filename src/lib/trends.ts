import { bodyweightJsonlPath, readJsonl, trendsPath, writeJson } from "./storage.ts"
import type { BodyWeightEntry, TrendsState } from "./types.ts"

export async function computeTrend(): Promise<TrendsState> {
  const entries = await readJsonl<BodyWeightEntry>(bodyweightJsonlPath())
  if (entries.length === 0) return { status: "no_data", entries: 0 }

  entries.sort((a, b) => a.date.localeCompare(b.date))

  const alpha = 2 / 8
  let ema = entries[0]!.weight_kg
  const emaValues: Array<{ date: string; value: number }> = [{ date: entries[0]!.date, value: ema }]

  for (const entry of entries.slice(1)) {
    ema = alpha * entry.weight_kg + (1 - alpha) * ema
    emaValues.push({ date: entry.date, value: Math.round(ema * 100) / 100 })
  }

  const currentEma = emaValues.at(-1)!.value
  const latestRaw = entries.at(-1)!.weight_kg
  const referenceDate = entries.at(-1)!.date

  let weekAgo: number | null = null
  for (const value of emaValues.toReversed()) {
    if (daysBetween(value.date, referenceDate) >= 7) {
      weekAgo = value.value
      break
    }
  }

  let twoWeeksAgo: number | null = null
  for (const value of emaValues.toReversed()) {
    if (daysBetween(value.date, referenceDate) >= 14) {
      twoWeeksAgo = value.value
      break
    }
  }

  const result: TrendsState = {
    current_ema_kg: currentEma,
    latest_raw_kg: latestRaw,
    week_change_kg: weekAgo === null ? null : round(currentEma - weekAgo),
    two_week_change_kg: twoWeeksAgo === null ? null : round(currentEma - twoWeeksAgo),
    stalled_14d: twoWeeksAgo === null ? false : Math.abs(round(currentEma - twoWeeksAgo)) < 0.1,
    n_entries: entries.length,
    last_entry_date: referenceDate,
    computed_at: new Date().toISOString().slice(0, 10),
  }

  await writeJson(trendsPath(), result)
  return result
}

export async function getTrendSummary(): Promise<string> {
  const entries = await readJsonl<BodyWeightEntry>(bodyweightJsonlPath())
  if (entries.length === 0) return "no weight data"
  const trend = await computeTrend()
  const ema = trend.current_ema_kg!
  const change = trend.week_change_kg
  if (change == null) return `${ema.toFixed(1)} kg (EMA, ${trend.n_entries} point(s))`
  const direction = change < -0.1 ? "↓" : change > 0.1 ? "↑" : "→"
  const stalled = trend.stalled_14d ? " ⚠ stalled" : ""
  return `${ema.toFixed(1)} kg ${direction} (${change >= 0 ? "+" : ""}${change.toFixed(1)} kg/wk)${stalled}`
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}

function daysBetween(aIso: string, bIso: string): number {
  const a = new Date(aIso)
  const b = new Date(bIso)
  return Math.floor((b.getTime() - a.getTime()) / 86_400_000)
}
