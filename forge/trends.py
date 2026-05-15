"""Body weight trend analysis (7-day exponential moving average)."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Optional

from forge.models import BodyWeightEntry
from forge.storage import bodyweight_jsonl_path, read_jsonl, trends_path, write_json


def compute_trend() -> dict:
    """Compute body weight trend and save to state/trends.json."""
    entries = read_jsonl(bodyweight_jsonl_path(), BodyWeightEntry)

    if not entries:
        return {"status": "no_data", "entries": 0}

    # Sort by date
    entries.sort(key=lambda e: e.date)

    # Simple 7-day EMA (alpha = 2/(7+1))
    alpha = 2 / (7 + 1)
    ema = entries[0].weight_kg
    ema_values: list[tuple[date, float]] = [(entries[0].date, ema)]

    for entry in entries[1:]:
        ema = alpha * entry.weight_kg + (1 - alpha) * ema
        ema_values.append((entry.date, round(ema, 2)))

    current_ema = ema_values[-1][1]
    latest_raw = entries[-1].weight_kg
    reference_date = entries[-1].date  # Use last entry date, not today

    # 7-day trend
    week_ago_ema = None
    for d, val in reversed(ema_values):
        if (reference_date - d).days >= 7:
            week_ago_ema = val
            break

    # 14-day trend (for stall detection)
    two_weeks_ago_ema = None
    for d, val in reversed(ema_values):
        if (reference_date - d).days >= 14:
            two_weeks_ago_ema = val
            break

    week_change = round(current_ema - week_ago_ema, 2) if week_ago_ema else None
    two_week_change = round(current_ema - two_weeks_ago_ema, 2) if two_weeks_ago_ema else None

    # Stall detection: < 0.1 kg change over 14 days
    stalled = two_week_change is not None and abs(two_week_change) < 0.1

    result = {
        "current_ema_kg": current_ema,
        "latest_raw_kg": latest_raw,
        "week_change_kg": week_change,
        "two_week_change_kg": two_week_change,
        "stalled_14d": stalled,
        "n_entries": len(entries),
        "last_entry_date": entries[-1].date.isoformat(),
        "computed_at": date.today().isoformat(),
    }

    write_json(trends_path(), result)
    return result


def get_trend_summary() -> str:
    """Return a one-line trend summary for display."""
    entries = read_jsonl(bodyweight_jsonl_path(), BodyWeightEntry)
    if not entries:
        return "no weight data"

    result = compute_trend()
    ema = result["current_ema_kg"]
    change = result.get("week_change_kg")

    if change is None:
        return f"{ema:.1f} kg (EMA, {result['n_entries']} point(s))"

    direction = "↓" if change < -0.1 else "↑" if change > 0.1 else "→"
    stall = " ⚠️ stalled" if result.get("stalled_14d") else ""
    return f"{ema:.1f} kg {direction} ({change:+.1f} kg/wk){stall}"
