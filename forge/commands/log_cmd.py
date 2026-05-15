"""forge log — Log workout or nutrition data."""

from __future__ import annotations

import json
from datetime import date

import typer
from rich.console import Console
from rich.panel import Panel
from rich.prompt import Confirm, Prompt

from forge.ai import chat, load_prompt
from forge.models import (
    ExerciseLog,
    ExerciseSet,
    NutritionLog,
    WorkoutLog,
)
from forge.storage import (
    append_jsonl,
    is_initialized,
    nutrition_log_path,
    workout_log_path,
    workouts_jsonl_path,
    write_md,
    read_md,
    current_plan_path,
    coach_notes_path,
)

console = Console()
app = typer.Typer(no_args_is_help=True)


# ---------------------------------------------------------------------------
# forge log workout
# ---------------------------------------------------------------------------


@app.command("workout")
def log_workout(
    paste: str = typer.Option("", "--paste", "-p", help="Free-text workout note to parse."),
    date_str: str = typer.Option("", "--date", "-d", help="Date (YYYY-MM-DD). Defaults to today."),
) -> None:
    """Log a workout session."""

    if not is_initialized():
        console.print("[red]Run [bold]forge init[/bold] first.[/red]")
        raise typer.Exit(1)

    log_date = _parse_date(date_str)

    if paste:
        _log_workout_from_paste(log_date, paste)
        return

    _log_workout_interactive(log_date)


def _parse_date(date_str: str) -> date:
    if date_str:
        try:
            return date.fromisoformat(date_str)
        except ValueError:
            console.print(f"[red]Invalid date: {date_str}. Using today.[/red]")
    return date.today()


def _log_workout_interactive(log_date: date) -> None:
    console.print(Panel(f"Workout Log — [bold]{log_date.isoformat()}[/bold]", border_style="cyan"))

    exercises: list[ExerciseLog] = []

    while True:
        ex_name = Prompt.ask("[cyan]Exercise name[/cyan] [dim](enter to finish)[/dim]", default="")
        if not ex_name.strip():
            break

        sets: list[ExerciseSet] = []
        set_num = 1
        while True:
            raw = Prompt.ask(
                f"  [cyan]Set {set_num}[/cyan] [dim]format: reps@load kg RPE x (or enter to finish)[/dim]",
                default="",
            )
            if not raw.strip():
                break
            s = _parse_set_string(raw)
            sets.append(s)
            set_num += 1

        pain = int(Prompt.ask("  [cyan]Pain during this exercise (0-10)[/cyan]", default="0") or "0")
        form_note = Prompt.ask("  [cyan]Form note[/cyan] [dim](optional)[/dim]", default="")

        exercises.append(ExerciseLog(name=ex_name, sets=sets, pain_during=pain, form_note=form_note))

    duration = Prompt.ask("[cyan]Session duration (minutes)[/cyan]", default="")
    difficulty_raw = Prompt.ask("[cyan]Overall session difficulty (1-10)[/cyan]", default="")
    missed = Prompt.ask("[cyan]Any missed/skipped work?[/cyan] [dim](optional)[/dim]", default="")
    raw_note = Prompt.ask("[cyan]Session notes[/cyan] [dim](optional)[/dim]", default="")

    workout = WorkoutLog(
        date=log_date,
        exercises=exercises,
        session_duration_min=int(duration) if duration.strip() else None,
        overall_difficulty=int(difficulty_raw) if difficulty_raw.strip() else None,
        raw_note=raw_note,
        missed_work=missed,
    )

    _save_and_summarise_workout(workout)


def _parse_set_string(raw: str) -> ExerciseSet:
    """Parse strings like '8@100kg RPE 7' or '10 @ 60 RPE8' loosely."""
    import re

    reps = None
    load = None
    rpe = None

    # reps
    m = re.search(r"(\d+)\s*@", raw)
    if m:
        reps = int(m.group(1))
    elif re.match(r"^\d+", raw):
        reps = int(re.match(r"^\d+", raw).group())

    # load
    m = re.search(r"@\s*([\d.]+)", raw)
    if m:
        load = float(m.group(1))

    # rpe
    m = re.search(r"[Rr][Pp][Ee]\s*([\d.]+)", raw)
    if m:
        rpe = float(m.group(1))

    return ExerciseSet(reps=reps, load_kg=load, rpe=rpe, note=raw)


def _log_workout_from_paste(log_date: date, paste_text: str) -> None:
    """Use AI to parse free-text workout note into structured data."""
    console.print("[dim]Parsing workout note…[/dim]")

    system = load_prompt("system")
    user = f"""Parse this workout log into JSON matching this schema exactly:
{{
  "exercises": [
    {{
      "name": str,
      "sets": [{{"reps": int or null, "load_kg": float or null, "rpe": float or null, "rir": int or null, "note": str}}],
      "pain_during": int 0-10,
      "form_note": str,
      "substitution_for": str,
      "skipped": bool
    }}
  ],
  "session_duration_min": int or null,
  "overall_difficulty": int 1-10 or null,
  "raw_note": str,
  "missed_work": str
}}

Workout note:
{paste_text}

Respond with ONLY the JSON object, no explanation."""

    raw = chat(system=system, user=user, temperature=0.1, max_tokens=1024)
    raw = raw.strip()
    if raw.startswith("```"):
        raw = "\n".join(raw.split("\n")[1:])
        if raw.endswith("```"):
            raw = raw[:-3]

    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        console.print(f"[red]Could not parse AI response:[/red]\n{raw}")
        raise typer.Exit(1)

    exercises = []
    for ex in data.get("exercises", []):
        sets = [ExerciseSet(**s) for s in ex.get("sets", [])]
        exercises.append(
            ExerciseLog(
                name=ex.get("name", "Unknown"),
                sets=sets,
                pain_during=ex.get("pain_during", 0),
                form_note=ex.get("form_note", ""),
                substitution_for=ex.get("substitution_for", ""),
                skipped=ex.get("skipped", False),
            )
        )

    workout = WorkoutLog(
        date=log_date,
        exercises=exercises,
        session_duration_min=data.get("session_duration_min"),
        overall_difficulty=data.get("overall_difficulty"),
        raw_note=paste_text,
        missed_work=data.get("missed_work", ""),
    )

    _save_and_summarise_workout(workout)


def _save_and_summarise_workout(workout: WorkoutLog) -> None:
    # Save JSONL
    append_jsonl(workouts_jsonl_path(), workout)

    # Write markdown log
    md = _format_workout_md(workout)
    write_md(workout_log_path(workout.date), md)

    # Track progression for each exercise
    progression_notes: list[str] = []
    for ex in workout.exercises:
        if ex.skipped or not ex.sets:
            continue
        loads = [s.load_kg for s in ex.sets if s.load_kg is not None]
        reps_list = [s.reps for s in ex.sets if s.reps is not None]
        rpes = [s.rpe for s in ex.sets if s.rpe is not None]
        if not loads or not reps_list:
            continue
        top_load = max(loads)
        avg_rpe = sum(rpes) / len(rpes) if rpes else None
        # Use the most common rep range top (assume rep target = max reps achieved or 12 if unknown)
        rep_range_top = max(reps_list)
        try:
            from forge.progression import record_exercise
            result = record_exercise(
                name=ex.name,
                sets_completed=len([s for s in ex.sets if not s.note.startswith("skip")]),
                reps_achieved=reps_list,
                load_kg=top_load,
                rpe=avg_rpe,
                rep_range_top=rep_range_top,
                log_date=workout.date,
            )
            progression_notes.append(f"**{ex.name}:** {result['summary']}")
        except Exception:
            pass

    # Display summary
    console.print(Panel(md, title=f"Workout — {workout.date.isoformat()}", border_style="green"))

    if progression_notes:
        console.print("\n[bold cyan]Progression Tracking:[/bold cyan]")
        for note in progression_notes:
            console.print(f"  • {note}")

    # AI: next session adjustments
    plan_text = read_md(current_plan_path())
    system = load_prompt("system")
    user = f"""Based on this workout log, identify:
1. Any exercises where progression should happen next session (all sets hit top of rep range at target RPE).
2. Any exercises where load should be repeated or regressed.
3. Any pain or form concerns to carry forward.
4. One sentence of honest feedback on the session.

Workout:
{md}

Current plan:
{plan_text[:2000]}

Keep response under 150 words. Be specific about which exercises and loads."""

    try:
        feedback = chat(system=system, user=user)
        console.print(Panel(feedback, title="Coach Feedback", border_style="cyan"))
    except Exception as e:
        console.print(f"[dim]AI feedback unavailable: {e}[/dim]")

    console.print(f"\n[dim]Saved to {workout_log_path(workout.date)}[/dim]")


def _format_workout_md(workout: WorkoutLog) -> str:
    lines = [f"# Workout — {workout.date.isoformat()}\n"]

    if workout.session_duration_min:
        lines.append(f"**Duration:** {workout.session_duration_min} min")
    if workout.overall_difficulty:
        lines.append(f"**Overall difficulty:** {workout.overall_difficulty}/10")
    lines.append("")

    for ex in workout.exercises:
        if ex.skipped:
            lines.append(f"- ~~{ex.name}~~ (skipped)")
            continue
        set_strs = []
        for s in ex.sets:
            parts = []
            if s.reps:
                parts.append(f"{s.reps} reps")
            if s.load_kg:
                parts.append(f"@ {s.load_kg} kg")
            if s.rpe:
                parts.append(f"RPE {s.rpe}")
            if s.rir is not None:
                parts.append(f"RIR {s.rir}")
            set_strs.append(" ".join(parts) if parts else s.note)
        lines.append(f"**{ex.name}**")
        for i, ss in enumerate(set_strs, 1):
            lines.append(f"  - Set {i}: {ss}")
        if ex.pain_during:
            lines.append(f"  - ⚠️ Pain: {ex.pain_during}/10")
        if ex.form_note:
            lines.append(f"  - Form: {ex.form_note}")
        if ex.substitution_for:
            lines.append(f"  - Sub for: {ex.substitution_for}")
        lines.append("")

    if workout.missed_work:
        lines.append(f"**Missed/skipped:** {workout.missed_work}")
    if workout.raw_note:
        lines.append(f"\n**Notes:** {workout.raw_note}")

    return "\n".join(lines)


# ---------------------------------------------------------------------------
# forge log nutrition
# ---------------------------------------------------------------------------


@app.command("nutrition")
def log_nutrition(
    date_str: str = typer.Option("", "--date", "-d", help="Date (YYYY-MM-DD). Defaults to today."),
) -> None:
    """Log nutrition data for the day."""

    if not is_initialized():
        console.print("[red]Run [bold]forge init[/bold] first.[/red]")
        raise typer.Exit(1)

    log_date = _parse_date(date_str)
    console.print(Panel(f"Nutrition Log — [bold]{log_date.isoformat()}[/bold]", border_style="cyan"))

    def _opt_float(prompt: str) -> float | None:
        raw = Prompt.ask(f"[cyan]{prompt}[/cyan] [dim](enter to skip)[/dim]", default="")
        if not raw.strip():
            return None
        try:
            return float(raw)
        except ValueError:
            return None

    def _opt_int(prompt: str) -> int | None:
        raw = Prompt.ask(f"[cyan]{prompt}[/cyan] [dim](enter to skip)[/dim]", default="")
        if not raw.strip():
            return None
        try:
            return int(raw)
        except ValueError:
            return None

    calories = _opt_int("Calories (kcal)")
    protein = _opt_float("Protein (g)")
    carbs = _opt_float("Carbs (g)")
    fats = _opt_float("Fats (g)")
    water = _opt_float("Water (L)")
    meals = _opt_int("Number of meals") or 0
    adherence = _opt_int("Adherence score (1-10)")
    note = Prompt.ask("[cyan]Note[/cyan] [dim](optional)[/dim]", default="")

    entry = NutritionLog(
        date=log_date,
        calories=calories,
        protein_g=protein,
        carbs_g=carbs,
        fats_g=fats,
        water_l=water,
        meals=meals,
        adherence=adherence,
        note=note,
    )

    md = _format_nutrition_md(entry)
    write_md(nutrition_log_path(log_date), md)

    console.print(Panel(md, title=f"Nutrition — {log_date.isoformat()}", border_style="green"))
    console.print(f"\n[dim]Saved to {nutrition_log_path(log_date)}[/dim]")


def _format_nutrition_md(entry: NutritionLog) -> str:
    lines = [f"# Nutrition — {entry.date.isoformat()}\n"]
    if entry.calories:
        lines.append(f"- **Calories:** {entry.calories} kcal")
    if entry.protein_g:
        lines.append(f"- **Protein:** {entry.protein_g} g")
    if entry.carbs_g:
        lines.append(f"- **Carbs:** {entry.carbs_g} g")
    if entry.fats_g:
        lines.append(f"- **Fats:** {entry.fats_g} g")
    if entry.water_l:
        lines.append(f"- **Water:** {entry.water_l} L")
    if entry.meals:
        lines.append(f"- **Meals:** {entry.meals}")
    if entry.adherence:
        lines.append(f"- **Adherence:** {entry.adherence}/10")
    if entry.note:
        lines.append(f"\n**Note:** {entry.note}")
    return "\n".join(lines)
