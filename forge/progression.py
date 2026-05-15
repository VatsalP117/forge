"""Progression engine: double-progression tracking per exercise."""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path
from typing import Optional

from forge.storage import forge_dir, read_json, write_json


# Exercise performance history lives in data/exercise-history.json
# Schema: {exercise_name: [{date, sets, reps_achieved, load_kg, rpe, top_of_range, next_action}]}


def _history_path() -> Path:
    return forge_dir() / "data" / "exercise-history.json"


def load_history() -> dict:
    return read_json(_history_path(), default={})


def save_history(history: dict) -> None:
    write_json(_history_path(), history)


def record_exercise(
    name: str,
    sets_completed: int,
    reps_achieved: list[int],
    load_kg: float,
    rpe: Optional[float],
    rep_range_top: int,
    log_date: Optional[date] = None,
) -> dict:
    """Record an exercise performance and determine progression action.

    Returns a dict with:
    - next_action: 'progress', 'repeat', 'regress', or 'deload'
    - next_load_kg: suggested load for next session
    - summary: plain-language explanation
    """
    history = load_history()
    key = name.lower().strip()

    if log_date is None:
        log_date = date.today()

    # Determine progression action
    all_sets_hit_top = all(r >= rep_range_top for r in reps_achieved) if reps_achieved else False
    rpe_ok = rpe is None or rpe <= 8.5

    if all_sets_hit_top and rpe_ok:
        next_action = "progress"
        # Default increment: 2.5 kg for upper body lifts, 5 kg for lower
        increment = 5.0 if load_kg >= 80 else 2.5
        next_load = round(load_kg + increment, 1)
        summary = f"All {sets_completed} sets hit {rep_range_top}+ reps at RPE {rpe or '?'}. Increase to {next_load} kg next session."
    elif rpe is not None and rpe > 9.5:
        next_action = "regress"
        next_load = round(load_kg * 0.90, 1)
        summary = f"RPE {rpe} too high. Reduce to {next_load} kg next session and rebuild."
    else:
        next_action = "repeat"
        next_load = load_kg
        summary = f"Repeat {load_kg} kg next session. {reps_achieved} reps this time."

    entry = {
        "date": log_date.isoformat(),
        "sets": sets_completed,
        "reps": reps_achieved,
        "load_kg": load_kg,
        "rpe": rpe,
        "next_action": next_action,
        "next_load_kg": next_load,
        "summary": summary,
    }

    if key not in history:
        history[key] = []
    history[key].append(entry)

    save_history(history)
    return entry


def get_last_performance(name: str) -> Optional[dict]:
    """Return the most recent performance entry for an exercise."""
    history = load_history()
    key = name.lower().strip()
    entries = history.get(key, [])
    if not entries:
        return None
    return entries[-1]


def get_progression_summary(name: str, n: int = 5) -> list[dict]:
    """Return the last n performances for an exercise."""
    history = load_history()
    key = name.lower().strip()
    return history.get(key, [])[-n:]
