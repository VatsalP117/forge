"""Bridge helpers that let the full-screen TUI reuse the existing CLI logic."""

from __future__ import annotations

from contextlib import contextmanager
from datetime import date
from pathlib import Path
from typing import Callable, Iterator, Optional

import typer
from rich.console import Console

from forge.models import (
    BodyWeightEntry,
    CheckIn,
    NutritionLog,
    SorenessRegion,
    WorkoutLog,
)
from forge.storage import (
    coach_notes_path,
    coach_rules_path,
    current_plan_path,
    forge_dir,
    goals_path,
    is_initialized,
    profile_path,
    read_md,
    settings_path,
    write_json,
    write_md,
)


def _clean_output(text: str) -> str:
    return text.strip() or "No output."


@contextmanager
def _captured_console(module, confirm: Optional[bool] = None) -> Iterator[Console]:
    """Swap a command module's console with a recording console."""

    console = Console(record=True, width=100)
    original_console = getattr(module, "console", None)
    original_confirm = typer.confirm
    try:
        if original_console is not None:
            setattr(module, "console", console)
        if confirm is not None:
            typer.confirm = lambda *args, **kwargs: confirm  # type: ignore[assignment]
        yield console
    finally:
        if original_console is not None:
            setattr(module, "console", original_console)
        typer.confirm = original_confirm


def _run_with_capture(module, func: Callable, *args, confirm: Optional[bool] = None, **kwargs) -> str:
    with _captured_console(module, confirm=confirm) as console:
        try:
            func(*args, **kwargs)
        except typer.Exit:
            pass
        return _clean_output(console.export_text())


def initialize_from_values(
    *,
    name: str,
    age: int,
    sex: str,
    height_cm: float,
    weight_kg: float,
    timezone: str,
    primary_goal: str,
    time_horizon_weeks: int,
    training_level: str,
    days_per_week: int,
    session_length: int,
    min_session: int,
    equipment_raw: str,
    injuries: str,
    avoided_movements: str,
    nutrition_mode: str,
    calorie_target: int,
    protein_target: int,
    coaching_style: str,
    force: bool = False,
) -> str:
    from forge.commands import init as init_cmd
    from forge.models import CoachingStyle, Goal, NutritionMode, Settings, TrainingLevel

    if is_initialized() and not force:
        return "Forge is already initialized.\nUse the Force toggle to rewrite your profile."

    equipment = [item.strip() for item in equipment_raw.split(",") if item.strip()]

    init_cmd._write_profile_md(
        name=name,
        age=age,
        sex=sex,
        height_cm=height_cm,
        weight_kg=weight_kg,
        training_level=training_level,
        equipment=equipment,
        injuries=injuries or "none",
        avoided_movements=avoided_movements or "none",
        coaching_style=coaching_style,
        nutrition_mode=nutrition_mode,
        timezone=timezone,
    )
    init_cmd._write_goals_md(
        primary_goal=primary_goal,
        time_horizon_weeks=time_horizon_weeks,
        weight_kg=weight_kg,
        days_per_week=days_per_week,
        calorie_target=calorie_target,
        protein_target=protein_target,
        nutrition_mode=nutrition_mode,
    )
    init_cmd._write_initial_plan(
        primary_goal=primary_goal,
        training_level=training_level,
        days_per_week=days_per_week,
        session_length=session_length,
        equipment=equipment,
    )
    init_cmd._write_coach_rules()
    init_cmd._write_coach_notes(name=name)

    settings = Settings(
        name=name,
        nutrition_mode=NutritionMode(nutrition_mode),
        timezone=timezone,
        initialized=True,
    )
    write_json(settings_path(), settings.model_dump(mode="json"))
    _ensure_exercises_seeded()

    return "\n".join(
        [
            "Forge initialized.",
            f"Name: {name}",
            f"Goal: {Goal(primary_goal).value} ({time_horizon_weeks} weeks)",
            f"Training: {days_per_week} day(s)/week x {session_length} min",
            f"Nutrition: {NutritionMode(nutrition_mode).value}",
            "",
            f"Created: {profile_path()}",
            f"Created: {goals_path()}",
            f"Created: {current_plan_path()}",
            f"Created: {coach_rules_path()}",
            f"Created: {coach_notes_path()}",
            "",
            "Next: open Check-in or Today from the sidebar.",
        ]
    )


def parse_soreness(text: str) -> list[SorenessRegion]:
    regions: list[SorenessRegion] = []
    raw_items = [item.strip() for item in text.split(",") if item.strip()]
    for item in raw_items:
        if ":" not in item:
            continue
        region, level_text = item.split(":", 1)
        try:
            level = int(level_text.strip())
        except ValueError:
            continue
        if 0 < level <= 10:
            regions.append(SorenessRegion(region=region.strip(), level=level))
    return regions


def submit_checkin_from_values(
    *,
    weight_kg: Optional[float],
    sleep_hours: float,
    sleep_quality: int,
    energy: int,
    stress: int,
    motivation: int,
    soreness_text: str,
    pain_flag: bool,
    pain_description: str,
    available_time_min: int,
    steps_yesterday: Optional[int],
    nutrition_adherence: Optional[int],
    note: str,
) -> str:
    from forge.commands import checkin as checkin_cmd

    soreness = parse_soreness(soreness_text)
    max_soreness = max((item.level for item in soreness), default=0)
    checkin = CheckIn(
        date=date.today(),
        weight_kg=weight_kg,
        sleep_hours=sleep_hours,
        sleep_quality=sleep_quality,
        energy=energy,
        stress=stress,
        soreness=soreness,
        max_soreness=max_soreness,
        pain_flag=pain_flag,
        pain_description=pain_description,
        motivation=motivation,
        available_time_min=available_time_min,
        steps_yesterday=steps_yesterday,
        nutrition_adherence=nutrition_adherence,
        note=note,
    )
    return _run_with_capture(checkin_cmd, checkin_cmd._process_and_save, checkin, weight_kg)


def submit_checkin_from_note(note: str) -> str:
    from forge.commands import checkin as checkin_cmd

    return _run_with_capture(checkin_cmd, checkin_cmd._paste_checkin, date.today(), note)


def generate_today_text(assume_green: bool = False) -> str:
    from forge.commands import today as today_cmd

    return _run_with_capture(today_cmd, today_cmd.today, False, confirm=assume_green)


def submit_workout_note(note: str, log_date: date) -> str:
    from forge.commands import log_cmd

    return _run_with_capture(log_cmd, log_cmd._log_workout_from_paste, log_date, note)


def submit_nutrition_values(
    *,
    log_date: date,
    calories: Optional[int],
    protein_g: Optional[float],
    carbs_g: Optional[float],
    fats_g: Optional[float],
    water_l: Optional[float],
    meals: int,
    adherence: Optional[int],
    note: str,
) -> str:
    from forge.commands import log_cmd

    entry = NutritionLog(
        date=log_date,
        calories=calories,
        protein_g=protein_g,
        carbs_g=carbs_g,
        fats_g=fats_g,
        water_l=water_l,
        meals=meals,
        adherence=adherence,
        note=note,
    )
    markdown = log_cmd._format_nutrition_md(entry)
    write_md(log_cmd.nutrition_log_path(log_date), markdown)
    return "\n".join([markdown, "", f"Saved to {log_cmd.nutrition_log_path(log_date)}"])


def run_status_text() -> str:
    from forge.commands import status as status_cmd

    return _run_with_capture(status_cmd, status_cmd.status)


def run_doctor_text() -> str:
    from forge.commands import doctor as doctor_cmd

    return _run_with_capture(doctor_cmd, doctor_cmd.doctor)


def run_review_text(apply_updates: bool) -> str:
    from forge.commands import review as review_cmd

    return _run_with_capture(review_cmd, review_cmd.review, "week", confirm=apply_updates)


def run_ask_text(question: str, full_context: bool) -> str:
    from forge.commands import ask_cmd

    return _run_with_capture(ask_cmd, ask_cmd.ask, question, full_context)


def run_exercise_search_text(query: str, category: str, muscle: str) -> str:
    from forge.commands import exercises as exercises_cmd

    _ensure_exercises_seeded()
    return _run_with_capture(exercises_cmd, exercises_cmd.search, query, category, muscle)


def run_plan_text(apply_schedule: bool) -> str:
    from forge.commands import plan_cmd

    return _run_with_capture(plan_cmd, plan_cmd.plan, "next-week", apply_schedule, confirm=apply_schedule)


def file_target_path(target: str) -> Path:
    mapping = {
        "profile": profile_path(),
        "goals": goals_path(),
        "plan": current_plan_path(),
        "rules": coach_rules_path(),
        "notes": coach_notes_path(),
    }
    if target not in mapping:
        raise KeyError(target)
    return mapping[target]


def load_file_preview(target: str) -> str:
    path = file_target_path(target)
    if not path.exists():
        return f"{path} does not exist yet."
    return f"{path}\n\n{read_md(path)}"


def default_data_path() -> Path:
    return Path(__file__).resolve().parent.parent / "data" / "exercises.json"


def _ensure_exercises_seeded() -> None:
    target = forge_dir() / "data" / "exercises.json"
    if target.exists():
        return
    source = default_data_path()
    if source.exists():
        write_md(target, source.read_text())
