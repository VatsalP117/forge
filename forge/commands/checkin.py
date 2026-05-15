"""forge checkin — Daily check-in with readiness scoring."""

from __future__ import annotations

import json
from datetime import date

import typer
from rich.console import Console
from rich.panel import Panel
from rich.prompt import Confirm, Prompt
from rich.table import Table

from forge.ai import chat, load_prompt
from forge.models import CheckIn, SorenessRegion
from forge.readiness import score_readiness
from forge.storage import (
    append_jsonl,
    daily_checkins_jsonl_path,
    daily_log_path,
    is_initialized,
    read_json,
    settings_path,
    today_state_path,
    readiness_path,
    write_json,
    write_md,
    bodyweight_jsonl_path,
)
from forge.models import BodyWeightEntry

console = Console()

STATUS_COLORS = {
    "green": "bold green",
    "yellow": "bold yellow",
    "red": "bold red",
}
STATUS_EMOJI = {"green": "🟢", "yellow": "🟡", "red": "🔴"}


def _ask(prompt: str, default: str = "") -> str:
    return Prompt.ask(f"[cyan]{prompt}[/cyan]", default=default)


def _ask_int(prompt: str, default: int, lo: int, hi: int) -> int:
    while True:
        raw = Prompt.ask(f"[cyan]{prompt}[/cyan]", default=str(default))
        try:
            v = int(raw)
            if lo <= v <= hi:
                return v
        except ValueError:
            pass
        console.print(f"[red]Please enter a number between {lo} and {hi}.[/red]")


def _ask_float_opt(prompt: str) -> float | None:
    raw = Prompt.ask(f"[cyan]{prompt}[/cyan] [dim](press enter to skip)[/dim]", default="")
    if not raw.strip():
        return None
    try:
        return float(raw)
    except ValueError:
        return None


def checkin(
    quick: bool = typer.Option(False, "--quick", "-q", help="Skip optional fields."),
    paste: str = typer.Option("", "--paste", "-p", help="Paste a free-text check-in note to parse."),
) -> None:
    """Daily check-in: log how you feel and get a readiness assessment."""

    if not is_initialized():
        console.print("[red]Run [bold]forge init[/bold] first.[/red]")
        raise typer.Exit(1)

    today = date.today()

    # If a paste is provided, use AI to extract structured data
    if paste:
        _paste_checkin(today, paste)
        return

    console.print(Panel(f"Daily Check-In — [bold]{today.isoformat()}[/bold]", border_style="cyan"))

    # --- Body weight ---
    weight_kg = _ask_float_opt("Body weight (kg)")

    # --- Sleep ---
    sleep_raw = Prompt.ask("[cyan]Sleep last night (hours)[/cyan]", default="7.0")
    try:
        sleep_hours = float(sleep_raw)
    except ValueError:
        sleep_hours = 7.0

    sleep_quality = _ask_int("Sleep quality (1-10)", 7, 1, 10)

    # --- Energy / stress / motivation ---
    energy = _ask_int("Energy level (1-10)", 7, 1, 10)
    stress = _ask_int("Stress level (1-10)", 3, 1, 10)
    motivation = _ask_int("Motivation to train (1-10)", 7, 1, 10)

    # --- Soreness ---
    soreness_list: list[SorenessRegion] = []
    if not quick:
        console.print("[cyan]Soreness — enter region and level, or press enter to skip each.[/cyan]")
        regions = ["chest", "back", "shoulders", "arms", "quads", "hamstrings", "glutes", "calves", "core"]
        for region in regions:
            raw = Prompt.ask(f"  {region} soreness (0-10)", default="0")
            try:
                level = int(raw)
                if level > 0:
                    soreness_list.append(SorenessRegion(region=region, level=level))
            except ValueError:
                pass

    # --- Pain ---
    pain_flag = Confirm.ask("[cyan]Any pain (not just soreness)?[/cyan]", default=False)
    pain_description = ""
    if pain_flag:
        pain_description = _ask("Describe the pain (location, movement, level 1-10)", "")

    # --- Available time ---
    available_time = _ask_int("Available training time today (minutes)", 60, 0, 300)

    # --- Optional ---
    steps = None
    nutrition_adherence = None
    if not quick:
        steps_raw = Prompt.ask("[cyan]Steps yesterday[/cyan] [dim](enter to skip)[/dim]", default="")
        if steps_raw.strip():
            try:
                steps = int(steps_raw)
            except ValueError:
                pass
        if read_json(settings_path(), {}).get("nutrition_mode", "none") != "none":
            nutrition_adherence = _ask_int("Nutrition adherence yesterday (1-10)", 8, 1, 10)

    note = _ask("Free note (optional)", "") if not quick else ""

    # --- Build model ---
    max_soreness = max((s.level for s in soreness_list), default=0)
    checkin_obj = CheckIn(
        date=today,
        weight_kg=weight_kg,
        sleep_hours=sleep_hours,
        sleep_quality=sleep_quality,
        energy=energy,
        stress=stress,
        soreness=soreness_list,
        max_soreness=max_soreness,
        pain_flag=pain_flag,
        pain_description=pain_description,
        motivation=motivation,
        available_time_min=available_time,
        steps_yesterday=steps,
        nutrition_adherence=nutrition_adherence,
        note=note,
    )

    _process_and_save(checkin_obj, weight_kg)


def _paste_checkin(today: date, paste_text: str) -> None:
    """Use AI to parse a free-text check-in note into structured data."""
    console.print(Panel("Parsing check-in note…", border_style="cyan"))
    system = load_prompt("system")
    user = f"""Parse this daily check-in note into a JSON object matching this schema:
{{
  "weight_kg": float or null,
  "sleep_hours": float,
  "sleep_quality": int 1-10,
  "energy": int 1-10,
  "stress": int 1-10,
  "soreness": [{{"region": str, "level": int 0-10}}],
  "pain_flag": bool,
  "pain_description": str,
  "motivation": int 1-10,
  "available_time_min": int,
  "steps_yesterday": int or null,
  "nutrition_adherence": int 1-10 or null,
  "note": str
}}

Use reasonable defaults for any missing fields (sleep_hours=7, quality/energy/motivation=7, stress=3).

Check-in note:
{paste_text}

Respond with ONLY the JSON object, no explanation."""

    raw = chat(system=system, user=user, temperature=0.1, max_tokens=512)
    # Strip markdown code fences if present
    raw = raw.strip()
    if raw.startswith("```"):
        raw = "\n".join(raw.split("\n")[1:])
        if raw.endswith("```"):
            raw = raw[:-3]

    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        console.print(f"[red]Could not parse AI response. Raw:[/red]\n{raw}")
        raise typer.Exit(1)

    soreness = [SorenessRegion(**s) for s in data.get("soreness", [])]
    max_soreness = max((s.level for s in soreness), default=0)

    checkin_obj = CheckIn(
        date=today,
        weight_kg=data.get("weight_kg"),
        sleep_hours=data.get("sleep_hours", 7.0),
        sleep_quality=data.get("sleep_quality", 7),
        energy=data.get("energy", 7),
        stress=data.get("stress", 3),
        soreness=soreness,
        max_soreness=max_soreness,
        pain_flag=data.get("pain_flag", False),
        pain_description=data.get("pain_description", ""),
        motivation=data.get("motivation", 7),
        available_time_min=data.get("available_time_min", 60),
        steps_yesterday=data.get("steps_yesterday"),
        nutrition_adherence=data.get("nutrition_adherence"),
        note=data.get("note", ""),
    )

    _process_and_save(checkin_obj, data.get("weight_kg"))


def _process_and_save(checkin_obj: CheckIn, weight_kg: float | None) -> None:
    today = checkin_obj.date

    # --- Score readiness ---
    readiness = score_readiness(checkin_obj)

    # --- Save body weight ---
    if weight_kg:
        append_jsonl(
            bodyweight_jsonl_path(),
            BodyWeightEntry(date=today, weight_kg=weight_kg),
        )

    # --- Save check-in to JSONL ---
    append_jsonl(daily_checkins_jsonl_path(), checkin_obj)

    # --- Write state files ---
    write_json(readiness_path(), readiness.model_dump(mode="json"))
    write_json(
        today_state_path(),
        {
            "date": today.isoformat(),
            "readiness_status": readiness.status.value,
            "readiness_score": readiness.score,
            "available_time_min": checkin_obj.available_time_min,
            "pain_flag": checkin_obj.pain_flag,
            "weight_kg": weight_kg,
        },
    )

    # --- Write daily log markdown ---
    log_md = _format_daily_log(checkin_obj, readiness)
    write_md(daily_log_path(today), log_md)

    # --- Display readiness panel ---
    status = readiness.status.value
    color = STATUS_COLORS[status]
    emoji = STATUS_EMOJI[status]

    table = Table.grid(padding=(0, 1))
    table.add_column(style="dim")
    table.add_column()
    table.add_row("Status", f"[{color}]{emoji} {status.upper()}[/{color}] ({readiness.score}/100)")
    if readiness.reasons:
        table.add_row("Reasons", ", ".join(readiness.reasons))

    console.print(Panel(table, title="Readiness", border_style=status))

    if readiness.recommended_adjustments:
        console.print("[bold]Recommended adjustments:[/bold]")
        for adj in readiness.recommended_adjustments:
            console.print(f"  • {adj}")

    # --- AI interpretation ---
    console.print("\n[dim]Getting coach commentary…[/dim]")
    system = load_prompt("system") + "\n\n" + load_prompt("daily-checkin")
    user = f"""Readiness score:
{json.dumps(readiness.model_dump(mode='json'), indent=2)}

Check-in data:
- Sleep: {checkin_obj.sleep_hours}h (quality {checkin_obj.sleep_quality}/10)
- Energy: {checkin_obj.energy}/10 | Stress: {checkin_obj.stress}/10 | Motivation: {checkin_obj.motivation}/10
- Max soreness: {checkin_obj.max_soreness}/10
- Pain: {checkin_obj.pain_flag} — {checkin_obj.pain_description}
- Available time: {checkin_obj.available_time_min} min
- Note: {checkin_obj.note}"""

    try:
        commentary = chat(system=system, user=user)
        console.print(Panel(commentary, title="Coach", border_style="cyan"))
    except Exception as e:
        console.print(f"[dim]AI commentary unavailable: {e}[/dim]")

    console.print(f"\n[dim]Logged to {daily_log_path(today)}[/dim]")
    console.print("[bold]Next:[/bold] run [bold]forge today[/bold] to get your adapted workout.")


def _format_daily_log(checkin: CheckIn, readiness) -> str:
    soreness_str = (
        "\n".join(f"  - {s.region}: {s.level}/10" for s in checkin.soreness)
        if checkin.soreness
        else "  - none reported"
    )
    return f"""# Daily Log — {checkin.date.isoformat()}

## Check-In

- **Weight:** {checkin.weight_kg or 'not logged'} kg
- **Sleep:** {checkin.sleep_hours}h (quality: {checkin.sleep_quality}/10)
- **Energy:** {checkin.energy}/10
- **Stress:** {checkin.stress}/10
- **Motivation:** {checkin.motivation}/10
- **Available time:** {checkin.available_time_min} min

## Soreness

{soreness_str}

## Pain

- **Flag:** {checkin.pain_flag}
- **Description:** {checkin.pain_description or 'none'}

## Readiness

- **Status:** {readiness.status.value.upper()} ({readiness.score}/100)
- **Reasons:** {', '.join(readiness.reasons)}
- **Adjustments:** {', '.join(readiness.recommended_adjustments) or 'none'}

## Notes

{checkin.note or '—'}
"""
