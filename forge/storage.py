"""File I/O helpers for Forge's local-first storage."""

from __future__ import annotations

import json
import os
from datetime import date, datetime
from pathlib import Path
from typing import Any, Optional, Type, TypeVar

from pydantic import BaseModel

T = TypeVar("T", bound=BaseModel)


def default_forge_dir() -> Path:
    """Return the default global Forge data directory."""
    return Path.home() / ".forge"


def forge_dir() -> Path:
    """Return the forge project root (directory containing memory/, logs/, etc.)."""
    env = os.environ.get("FORGE_DIR")
    if env:
        return Path(env).expanduser()
    return default_forge_dir()


def _ensure(path: Path) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


# ---------------------------------------------------------------------------
# JSON helpers
# ---------------------------------------------------------------------------


def read_json(path: Path, default: Any = None) -> Any:
    if not path.exists():
        return default
    return json.loads(path.read_text())


def write_json(path: Path, data: Any) -> None:
    _ensure(path).write_text(json.dumps(data, indent=2, default=str))


def read_model(path: Path, model: Type[T], default: Optional[T] = None) -> Optional[T]:
    raw = read_json(path)
    if raw is None:
        return default
    return model.model_validate(raw)


def write_model(path: Path, obj: BaseModel) -> None:
    write_json(path, obj.model_dump(mode="json"))


# ---------------------------------------------------------------------------
# JSONL helpers
# ---------------------------------------------------------------------------


def append_jsonl(path: Path, obj: BaseModel) -> None:
    _ensure(path)
    with path.open("a") as f:
        f.write(obj.model_dump_json() + "\n")


def read_jsonl(path: Path, model: Type[T]) -> list[T]:
    if not path.exists():
        return []
    results = []
    for line in path.read_text().splitlines():
        line = line.strip()
        if line:
            results.append(model.model_validate_json(line))
    return results


# ---------------------------------------------------------------------------
# Markdown helpers
# ---------------------------------------------------------------------------


def read_md(path: Path) -> str:
    if not path.exists():
        return ""
    return path.read_text()


def write_md(path: Path, content: str) -> None:
    _ensure(path).write_text(content)


# ---------------------------------------------------------------------------
# Structured paths
# ---------------------------------------------------------------------------


def settings_path() -> Path:
    return forge_dir() / "data" / "settings.json"


def profile_path() -> Path:
    return forge_dir() / "memory" / "profile.md"


def goals_path() -> Path:
    return forge_dir() / "memory" / "goals.md"


def current_plan_path() -> Path:
    return forge_dir() / "memory" / "current-plan.md"


def coach_rules_path() -> Path:
    return forge_dir() / "memory" / "coach-rules.md"


def coach_notes_path() -> Path:
    return forge_dir() / "memory" / "coach-notes.md"


def today_state_path() -> Path:
    return forge_dir() / "state" / "today.json"


def readiness_path() -> Path:
    return forge_dir() / "state" / "readiness.json"


def trends_path() -> Path:
    return forge_dir() / "state" / "trends.json"


def daily_log_path(d: date) -> Path:
    return forge_dir() / "logs" / "daily" / f"{d.isoformat()}.md"


def workout_log_path(d: date) -> Path:
    return forge_dir() / "logs" / "workouts" / f"{d.isoformat()}.md"


def nutrition_log_path(d: date) -> Path:
    return forge_dir() / "logs" / "nutrition" / f"{d.isoformat()}.md"


def workouts_jsonl_path() -> Path:
    return forge_dir() / "data" / "workouts.jsonl"


def bodyweight_jsonl_path() -> Path:
    return forge_dir() / "data" / "bodyweight.jsonl"


def daily_checkins_jsonl_path() -> Path:
    return forge_dir() / "data" / "daily-checkins.jsonl"


def weekly_review_path(iso_week: str) -> Path:
    return forge_dir() / "reviews" / f"{iso_week}.md"


def prompt_path(name: str) -> Path:
    return forge_dir() / "prompts" / f"{name}.md"


# ---------------------------------------------------------------------------
# Context builder — assembles relevant context for AI prompts
# ---------------------------------------------------------------------------


def build_context(
    *,
    include_profile: bool = True,
    include_goals: bool = True,
    include_plan: bool = True,
    include_rules: bool = True,
    include_notes: bool = True,
    include_today: bool = True,
    include_readiness: bool = True,
    last_n_checkins: int = 7,
    last_n_workouts: int = 5,
) -> str:
    parts: list[str] = []

    def _section(title: str, content: str) -> None:
        if content.strip():
            parts.append(f"## {title}\n\n{content.strip()}")

    if include_profile:
        _section("Profile", read_md(profile_path()))
    if include_goals:
        _section("Goals", read_md(goals_path()))
    if include_plan:
        _section("Current Training Plan", read_md(current_plan_path()))
    if include_rules:
        _section("Coach Rules", read_md(coach_rules_path()))
    if include_notes:
        _section("Coach Notes", read_md(coach_notes_path()))

    if include_readiness:
        r = read_json(readiness_path())
        if r:
            _section("Readiness (Today)", json.dumps(r, indent=2))

    if include_today:
        t = read_json(today_state_path())
        if t:
            _section("Today State", json.dumps(t, indent=2))

    # Recent check-ins
    fd = forge_dir()
    daily_dir = fd / "logs" / "daily"
    if daily_dir.exists():
        logs = sorted(daily_dir.glob("*.md"), reverse=True)[:last_n_checkins]
        for p in reversed(logs):
            _section(f"Daily Log {p.stem}", p.read_text())

    # Recent workouts
    workout_dir = fd / "logs" / "workouts"
    if workout_dir.exists():
        wlogs = sorted(workout_dir.glob("*.md"), reverse=True)[:last_n_workouts]
        for p in reversed(wlogs):
            _section(f"Workout Log {p.stem}", p.read_text())

    return "\n\n---\n\n".join(parts)


def is_initialized() -> bool:
    s = settings_path()
    if not s.exists():
        return False
    data = read_json(s, {})
    return data.get("initialized", False)
