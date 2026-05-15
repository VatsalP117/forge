"""forge status — Concise snapshot of current state."""

from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path

import typer
from rich.console import Console
from rich.panel import Panel
from rich.table import Table

from forge.storage import (
    bodyweight_jsonl_path,
    forge_dir,
    is_initialized,
    read_json,
    readiness_path,
    settings_path,
    today_state_path,
)
from forge.models import BodyWeightEntry

console = Console()

STATUS_EMOJI = {"green": "🟢", "yellow": "🟡", "red": "🔴"}


def status() -> None:
    """Show a concise snapshot of your current training state."""

    if not is_initialized():
        console.print("[yellow]Forge not initialized. Run [bold]forge init[/bold].[/yellow]")
        raise typer.Exit()

    today = date.today()
    settings = read_json(settings_path(), {})
    readiness = read_json(readiness_path())
    state = read_json(today_state_path())

    table = Table.grid(padding=(0, 2))
    table.add_column(style="bold dim", width=20)
    table.add_column()

    # Date
    table.add_row("Date", today.isoformat())

    # Readiness
    if readiness and readiness.get("date") == today.isoformat():
        r_status = readiness["status"]
        r_score = readiness["score"]
        emoji = STATUS_EMOJI.get(r_status, "⚪")
        table.add_row("Readiness", f"{emoji} {r_status.upper()} ({r_score}/100)")
        reasons = readiness.get("reasons", [])
        if reasons:
            table.add_row("", "[dim]" + ", ".join(reasons) + "[/dim]")
    else:
        table.add_row("Readiness", "[dim]No check-in today — run forge checkin[/dim]")

    # Available time
    if state and state.get("date") == today.isoformat():
        table.add_row("Available time", f"{state.get('available_time_min', '?')} min")

    # Weekly completion
    completion = _weekly_completion(today)
    table.add_row("This week", completion)

    # Weight trend
    try:
        from forge.trends import get_trend_summary
        weight_info = get_trend_summary()
    except Exception:
        weight_info = _weight_trend()
    if weight_info:
        table.add_row("Weight trend", weight_info)

    # Pain flag
    if state and state.get("pain_flag"):
        table.add_row("⚠️  Pain flag", "[red]Active — see daily log[/red]")

    # Next steps
    if not (state and state.get("date") == today.isoformat()):
        next_steps = "[bold]forge checkin[/bold] → [bold]forge today[/bold]"
    else:
        next_steps = "[bold]forge today[/bold] for today's workout"
    table.add_row("Next step", next_steps)

    console.print(Panel(table, title="[bold]Forge Status[/bold]", border_style="cyan"))


def _weekly_completion(today: date) -> str:
    """Count workout logs in the current week (Mon–Sun)."""
    week_start = today - timedelta(days=today.weekday())
    workout_dir = forge_dir() / "logs" / "workouts"
    if not workout_dir.exists():
        return "0 workouts logged this week"

    count = 0
    for i in range(7):
        d = week_start + timedelta(days=i)
        if d > today:
            break
        if (workout_dir / f"{d.isoformat()}.md").exists():
            count += 1

    return f"{count} workout(s) logged this week"


def _weight_trend() -> str:
    """Compute a simple 7-day weight trend."""
    path = bodyweight_jsonl_path()
    if not path.exists():
        return ""

    from forge.storage import read_jsonl

    entries = read_jsonl(path, BodyWeightEntry)
    if not entries:
        return ""

    today = date.today()
    recent = [e for e in entries if (today - e.date).days <= 14]
    if len(recent) < 2:
        last = entries[-1]
        return f"{last.weight_kg} kg (only {len(recent)} point(s))"

    # Simple linear trend
    first_half = [e for e in recent if (today - e.date).days > 7]
    second_half = [e for e in recent if (today - e.date).days <= 7]

    if first_half and second_half:
        avg1 = sum(e.weight_kg for e in first_half) / len(first_half)
        avg2 = sum(e.weight_kg for e in second_half) / len(second_half)
        diff = avg2 - avg1
        direction = "↓" if diff < -0.1 else "↑" if diff > 0.1 else "→"
        return f"{avg2:.1f} kg {direction} ({diff:+.1f} kg vs prev week)"

    last = recent[-1]
    return f"{last.weight_kg} kg (latest)"
