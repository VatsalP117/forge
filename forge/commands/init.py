"""forge init — First-time setup wizard."""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path

import typer
from rich.console import Console
from rich.panel import Panel
from rich.prompt import Confirm, Prompt

from forge.models import (
    CoachingStyle,
    Goal,
    NutritionMode,
    Settings,
    TrainingLevel,
)
from forge.storage import (
    coach_notes_path,
    coach_rules_path,
    current_plan_path,
    forge_dir,
    goals_path,
    is_initialized,
    profile_path,
    settings_path,
    write_json,
    write_md,
)

console = Console()


def _ask(prompt: str, default: str = "") -> str:
    return Prompt.ask(f"[cyan]{prompt}[/cyan]", default=default)


def _ask_int(prompt: str, default: int, lo: int = 0, hi: int = 9999) -> int:
    while True:
        raw = Prompt.ask(f"[cyan]{prompt}[/cyan]", default=str(default))
        try:
            v = int(raw)
            if lo <= v <= hi:
                return v
        except ValueError:
            pass
        console.print(f"[red]Please enter a number between {lo} and {hi}.[/red]")


def _ask_float(prompt: str, default: float) -> float:
    while True:
        raw = Prompt.ask(f"[cyan]{prompt}[/cyan]", default=str(default))
        try:
            return float(raw)
        except ValueError:
            console.print("[red]Please enter a number.[/red]")


def _choose(prompt: str, options: list[str], default: str) -> str:
    opts_display = " / ".join(f"[bold]{o}[/bold]" if o == default else o for o in options)
    console.print(f"[cyan]{prompt}[/cyan]  {opts_display}")
    while True:
        raw = Prompt.ask("", default=default).strip().lower()
        if raw in options:
            return raw
        console.print(f"[red]Choose one of: {', '.join(options)}[/red]")


def init(
    force: bool = typer.Option(False, "--force", help="Re-run setup even if already initialized."),
) -> None:
    """Initialize Forge and create your personal coach profile."""

    if is_initialized() and not force:
        console.print(
            Panel(
                "Forge is already initialized.\nRun [bold]forge status[/bold] to see your current state.\nUse [bold]--force[/bold] to redo setup.",
                title="Already initialized",
                border_style="yellow",
            )
        )
        raise typer.Exit()

    console.print(
        Panel(
            "Welcome to [bold green]Forge[/bold green] 🏋️\n\nI'll ask you a few questions to build your coaching profile.\nThis takes about 3-5 minutes and only needs to be done once.",
            title="Setup",
            border_style="green",
        )
    )

    # --- Identity ---
    console.rule("[bold]Identity[/bold]")
    name = _ask("Your first name", "Vatsal")
    age = _ask_int("Age", 25, 13, 99)
    sex = _choose("Biological sex (used for calorie estimates)", ["male", "female", "other"], "male")
    height_cm = _ask_float("Height (cm)", 175.0)
    weight_kg = _ask_float("Current body weight (kg)", 75.0)
    timezone = _ask("Timezone (e.g. Asia/Kolkata)", "Asia/Kolkata")

    # --- Goal ---
    console.rule("[bold]Goal[/bold]")
    goal_options = [g.value for g in Goal]
    primary_goal = _choose("Primary goal for the next 12-16 weeks", goal_options, "muscle_gain")
    time_horizon_weeks = _ask_int("Time horizon (weeks)", 16, 4, 52)

    # --- Training ---
    console.rule("[bold]Training[/bold]")
    level_options = [l.value for l in TrainingLevel]
    training_level = _choose("Training experience level", level_options, "intermediate")
    days_per_week = _ask_int("Training days per week (realistic)", 4, 1, 7)
    session_length = _ask_int("Target session length (minutes)", 60, 20, 180)
    min_session = _ask_int("Minimum fallback session length (minutes)", 30, 10, 60)
    equipment_raw = _ask(
        "Available equipment (comma-separated: barbell, dumbbells, machines, cables, cardio, etc.)",
        "barbell, dumbbells, machines, cables, cardio",
    )
    equipment = [e.strip() for e in equipment_raw.split(",") if e.strip()]

    # --- Injuries ---
    console.rule("[bold]Injuries & Constraints[/bold]")
    has_injury = Confirm.ask("[cyan]Any current injuries, pain patterns, or movements to avoid?[/cyan]", default=False)
    injuries = "none"
    avoided_movements = "none"
    if has_injury:
        injuries = _ask("Describe current injuries or pain patterns", "none")
        avoided_movements = _ask("Movements or exercises to avoid", "none")

    # --- Nutrition ---
    console.rule("[bold]Nutrition[/bold]")
    nutrition_options = [n.value for n in NutritionMode]
    nutrition_mode = _choose(
        "Nutrition tracking mode",
        nutrition_options,
        "calories_macros",
    )
    calorie_target = 0
    protein_target = 0
    if nutrition_mode != "none":
        calorie_target = _ask_int("Daily calorie target (0 = let coach estimate)", 0, 0, 10000)
        protein_target = _ask_int("Daily protein target in grams (0 = let coach estimate)", 0, 0, 600)

    # --- Coaching style ---
    console.rule("[bold]Coaching Style[/bold]")
    style_options = [s.value for s in CoachingStyle]
    coaching_style = _choose("Preferred coaching tone", style_options, "mixed")

    # --- Confirmation ---
    console.rule()
    console.print(
        Panel(
            f"Name: {name}\nAge: {age} | Sex: {sex} | Height: {height_cm} cm | Weight: {weight_kg} kg\n"
            f"Goal: {primary_goal} ({time_horizon_weeks}w) | Level: {training_level}\n"
            f"Training: {days_per_week}d/wk × {session_length} min (min {min_session} min)\n"
            f"Equipment: {', '.join(equipment)}\n"
            f"Injuries: {injuries}\n"
            f"Nutrition: {nutrition_mode}"
            + (f" | Calories: {calorie_target} | Protein: {protein_target}g" if nutrition_mode != "none" else ""),
            title="Profile Summary",
            border_style="blue",
        )
    )

    if not Confirm.ask("[cyan]Create profile with these settings?[/cyan]", default=True):
        console.print("[yellow]Setup cancelled.[/yellow]")
        raise typer.Exit()

    # --- Write files ---
    _write_profile_md(
        name=name,
        age=age,
        sex=sex,
        height_cm=height_cm,
        weight_kg=weight_kg,
        training_level=training_level,
        equipment=equipment,
        injuries=injuries,
        avoided_movements=avoided_movements,
        coaching_style=coaching_style,
        nutrition_mode=nutrition_mode,
        timezone=timezone,
    )

    _write_goals_md(
        primary_goal=primary_goal,
        time_horizon_weeks=time_horizon_weeks,
        weight_kg=weight_kg,
        days_per_week=days_per_week,
        calorie_target=calorie_target,
        protein_target=protein_target,
        nutrition_mode=nutrition_mode,
    )

    _write_initial_plan(
        primary_goal=primary_goal,
        training_level=training_level,
        days_per_week=days_per_week,
        session_length=session_length,
        equipment=equipment,
    )

    _write_coach_rules()
    _write_coach_notes(name=name)

    settings = Settings(
        name=name,
        nutrition_mode=NutritionMode(nutrition_mode),
        timezone=timezone,
        initialized=True,
    )
    write_json(settings_path(), settings.model_dump(mode="json"))

    console.print(
        Panel(
            "✅  Profile created.\n\n"
            "Next steps:\n"
            "  [bold]forge checkin[/bold]  — do your first daily check-in\n"
            "  [bold]forge today[/bold]    — get today's adapted workout\n"
            "  [bold]forge status[/bold]   — see your current state",
            title="[green]Forge initialized[/green]",
            border_style="green",
        )
    )


# ---------------------------------------------------------------------------
# File writers
# ---------------------------------------------------------------------------


def _write_profile_md(**kwargs) -> None:  # type: ignore[override]
    content = f"""# Profile

## Identity

- **Name:** {kwargs['name']}
- **Age:** {kwargs['age']}
- **Sex:** {kwargs['sex']}
- **Height:** {kwargs['height_cm']} cm
- **Timezone:** {kwargs['timezone']}

## Training

- **Level:** {kwargs['training_level']}
- **Equipment:** {', '.join(kwargs['equipment'])}
- **Coaching style:** {kwargs['coaching_style']}

## Health & Constraints

- **Current injuries/pain:** {kwargs['injuries']}
- **Movements to avoid:** {kwargs['avoided_movements']}

## Nutrition

- **Mode:** {kwargs['nutrition_mode']}

## Medical Disclaimer

Forge is a coaching tool, not a medical service. Consult a licensed physician, physical therapist, or registered dietitian for medical, injury, or clinical nutrition concerns.
"""
    write_md(profile_path(), content)


def _write_goals_md(**kwargs) -> None:  # type: ignore[override]
    nutrition_note = ""
    if kwargs["nutrition_mode"] != "none" and (kwargs["calorie_target"] or kwargs["protein_target"]):
        nutrition_note = (
            f"- Daily calories: {kwargs['calorie_target'] or 'coach estimate'}\n"
            f"- Daily protein: {kwargs['protein_target'] or 'coach estimate'} g\n"
        )

    content = f"""# Goals

## Primary Goal

**{kwargs['primary_goal']}** — {kwargs['time_horizon_weeks']}-week horizon.

## Success Metrics

- Training {kwargs['days_per_week']}x/week with ≥ 80% completion rate.
- Progressive overload on main lifts over the block.
{nutrition_note}
## Non-Negotiables

- Avoid injury. Pain ≥ 4/10 during any movement → stop and substitute.
- Maintain training habit even during high-stress or low-energy weeks (minimum 30-min session).

## Tradeoffs

- Physique > pure strength numbers.
- Consistency > perfection.
"""
    write_md(goals_path(), content)


def _write_initial_plan(
    primary_goal: str,
    training_level: str,
    days_per_week: int,
    session_length: int,
    equipment: list[str],
) -> None:
    has_barbell = "barbell" in " ".join(equipment).lower()
    today_str = date.today().isoformat()

    if days_per_week >= 4:
        split = "Upper/Lower 4-day split"
        schedule = """## Weekly Schedule

| Day       | Session              |
|-----------|----------------------|
| Monday    | Upper A (Push focus) |
| Tuesday   | Lower A (Squat focus)|
| Wednesday | Rest or light cardio |
| Thursday  | Upper B (Pull focus) |
| Friday    | Lower B (Hinge focus)|
| Sat/Sun   | Rest / active recovery |"""
        day_templates = _upper_lower_templates(has_barbell)
    else:
        split = "Full-body 3-day split"
        schedule = """## Weekly Schedule

| Day       | Session        |
|-----------|----------------|
| Monday    | Full Body A    |
| Wednesday | Full Body B    |
| Friday    | Full Body C    |
| Other     | Rest / cardio  |"""
        day_templates = _full_body_templates(has_barbell)

    content = f"""# Current Training Plan

## Block Info

- **Name:** Foundation Block 1
- **Started:** {today_str}
- **Duration:** 8 weeks
- **Split:** {split}
- **Goal:** {primary_goal}
- **Session length:** {session_length} min (minimum 30 min)

{schedule}

{day_templates}

## Progression Rules

- **Double progression:** Hit all sets at top of rep range at target RPE → increase load by smallest available increment next session.
- **Repeat load:** Miss reps or RPE too high → repeat same load.
- **Regress:** Pain or form breakdown → reduce load 10% or substitute.

## Cardio

- 2-3 × 10-20 min moderate cardio per week (incline walk, bike, etc.) on non-training or after-session.
- Goal: 150+ min/week moderate activity.

## Deload Rules

- After every 4th training week, reduce all working sets by 40-50% for one week.
- Auto-deload triggered by: 3 consecutive yellow/red readiness days, 15%+ performance decline, or user request.

## Known Substitutions

| Exercise         | If unavailable or painful      |
|------------------|-------------------------------|
| Barbell Squat    | Goblet Squat / Leg Press      |
| Deadlift         | Romanian DL / Cable Pull-Through |
| Bench Press      | DB Press / Cable Fly          |
| Overhead Press   | DB Shoulder Press / Landmine  |
| Pull-Up          | Lat Pulldown / Assisted Pull-Up |
| Barbell Row      | DB Row / Cable Row            |
"""
    write_md(current_plan_path(), content)


def _upper_lower_templates(has_barbell: bool) -> str:
    bb = "Barbell " if has_barbell else "DB "
    return f"""## Day Templates

### Upper A — Push Focus
1. {bb}Bench Press — 3×6-8 @ RPE 7-8  rest 2-3 min
2. Incline DB Press — 3×10-12 @ RPE 7  rest 90 s
3. Cable Lateral Raise — 3×15-20 @ RPE 7  rest 60 s
4. Overhead Tricep Extension — 3×12-15 @ RPE 7  rest 60 s
5. Face Pull — 2×20 @ RPE 6  rest 60 s

### Lower A — Squat Focus
1. {bb}Squat — 3×5-6 @ RPE 7-8  rest 3 min
2. Romanian Deadlift — 3×10-12 @ RPE 7  rest 2 min
3. Leg Press — 3×12-15 @ RPE 7  rest 90 s
4. Leg Curl — 3×12-15 @ RPE 7  rest 60 s
5. Calf Raise — 3×15-20 @ RPE 6  rest 60 s

### Upper B — Pull Focus
1. {bb}Row — 3×8-10 @ RPE 7-8  rest 2-3 min
2. Lat Pulldown / Pull-Up — 3×8-12 @ RPE 7  rest 90 s
3. Face Pull — 2×20 @ RPE 6  rest 60 s
4. {bb}Overhead Press — 3×8-10 @ RPE 7  rest 2 min
5. Bicep Curl — 3×12-15 @ RPE 7  rest 60 s

### Lower B — Hinge Focus
1. {'Deadlift' if has_barbell else 'DB Romanian Deadlift'} — 3×5-6 @ RPE 7-8  rest 3 min
2. Bulgarian Split Squat — 3×10 each @ RPE 7  rest 90 s
3. Leg Extension — 3×15 @ RPE 6  rest 60 s
4. Hip Thrust — 3×12-15 @ RPE 7  rest 90 s
5. Standing Calf Raise — 3×15-20 @ RPE 6  rest 60 s
"""


def _full_body_templates(has_barbell: bool) -> str:
    bb = "Barbell " if has_barbell else "DB "
    return f"""## Day Templates

### Full Body A
1. {bb}Squat — 3×6-8 @ RPE 7-8  rest 2-3 min
2. {bb}Bench Press — 3×8-10 @ RPE 7  rest 90 s
3. {bb}Row — 3×8-10 @ RPE 7  rest 90 s
4. DB Lateral Raise — 3×15 @ RPE 7  rest 60 s
5. Plank — 3×30-45 s

### Full Body B
1. {'Deadlift' if has_barbell else 'DB Romanian Deadlift'} — 3×5-6 @ RPE 7-8  rest 3 min
2. Incline DB Press — 3×10-12 @ RPE 7  rest 90 s
3. Lat Pulldown — 3×10-12 @ RPE 7  rest 90 s
4. Overhead Press — 3×10 @ RPE 7  rest 90 s
5. Leg Curl — 3×12-15 @ RPE 6  rest 60 s

### Full Body C
1. Leg Press — 3×10-12 @ RPE 7  rest 90 s
2. Push-Up or DB Press — 3×12-15 @ RPE 7  rest 60 s
3. Cable Row — 3×12-15 @ RPE 7  rest 60 s
4. Bicep Curl — 2×15 @ RPE 7  rest 60 s
5. Tricep Pushdown — 2×15 @ RPE 7  rest 60 s
"""


def _write_coach_rules() -> None:
    content = """# Coach Rules

## Readiness Rules

If sleep < 6h AND soreness ≥ 7/10:
- Reduce lower-body load 5-10% or reduce hard sets by 1-2.
- Avoid new PR attempts.
- Preserve the habit with a shorter session if needed.

If readiness score < 40 (red):
- Skip hard training.
- Substitute: 20-min walk, mobility/stretching, or full rest.

If pain during any exercise ≥ 4/10:
- Stop that movement.
- Substitute a pain-free regression from the substitutions table.
- Record trigger in the workout log. Reassess next day.

## Red Flags — Seek Professional Care Immediately

- Chest pain, fainting, severe shortness of breath.
- Sudden severe or sharp pain.
- Numbness, tingling, weakness, or radiating symptoms.
- Swelling, deformity, or inability to bear weight.
- Rapid unexplained weight loss.
- Disordered eating signals.

## Progression Rules

Double progression:
- If ALL sets hit the TOP of the rep range at target RPE → increase load by the smallest available increment next session.
- If reps missed OR RPE too high → repeat same load.
- If form breakdown or pain → reduce load 10% or substitute.

## Nutrition Rules

If weight trend stalls for 14 days during fat loss:
- Check nutrition adherence first.
- If adherence ≥ 8/10, reduce calories by 150-250/day OR add 1500-2500 daily steps.
- Do not change calories more than once per week.

Conservative calorie bounds:
- Minimum: 1600 kcal/day.
- Maximum deficit: 500 kcal/day below TDEE.
- Preferred rate: 0.5-0.8% body weight/week.

## Deload Rules

Trigger a deload week when:
- Scheduled: every 4th training week.
- Performance decline of ≥ 15% on main lifts two weeks in a row.
- 3+ consecutive red or yellow readiness days.
- User request.

During deload: reduce all working sets by 40-50%, keep same exercises and frequency.
"""
    write_md(coach_rules_path(), content)


def _write_coach_notes(name: str) -> None:
    content = f"""# Coach Notes

Ongoing observations about {name}'s training and recovery patterns.

---

*Notes will be added automatically as patterns are observed.*
"""
    write_md(coach_notes_path(), content)
