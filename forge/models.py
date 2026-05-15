"""Pydantic data models for Forge."""

from __future__ import annotations

from datetime import date, datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Enums
# ---------------------------------------------------------------------------


class Goal(str, Enum):
    muscle_gain = "muscle_gain"
    fat_loss = "fat_loss"
    strength = "strength"
    recomposition = "recomposition"
    endurance = "endurance"
    general_health = "general_health"
    sport_performance = "sport_performance"


class TrainingLevel(str, Enum):
    beginner = "beginner"
    intermediate = "intermediate"
    advanced = "advanced"


class NutritionMode(str, Enum):
    none = "none"
    protein_habits = "protein_habits"
    calories_macros = "calories_macros"


class CoachingStyle(str, Enum):
    direct = "direct"
    gentle = "gentle"
    analytical = "analytical"
    minimalist = "minimalist"
    motivational = "motivational"
    mixed = "mixed"


class ReadinessStatus(str, Enum):
    green = "green"
    yellow = "yellow"
    red = "red"


# ---------------------------------------------------------------------------
# Settings (data/settings.json)
# ---------------------------------------------------------------------------


class Settings(BaseModel):
    name: str = "Vatsal"
    openai_model: str = "gpt-4o"
    nutrition_mode: NutritionMode = NutritionMode.calories_macros
    timezone: str = "Asia/Kolkata"
    forge_dir: str = "."
    initialized: bool = False
    version: str = "0.1.0"


# ---------------------------------------------------------------------------
# Profile snapshot (stored in memory/profile.md, echoed in state)
# ---------------------------------------------------------------------------


class Profile(BaseModel):
    name: str
    age: int
    sex: str
    height_cm: float
    weight_kg: float
    training_level: TrainingLevel
    primary_goal: Goal
    days_per_week: int
    session_length_min: int
    min_session_length_min: int = 30
    equipment: list[str] = Field(default_factory=list)
    injuries: str = "none"
    avoided_movements: str = "none"
    coaching_style: CoachingStyle = CoachingStyle.mixed
    nutrition_mode: NutritionMode = NutritionMode.calories_macros
    timezone: str = "Asia/Kolkata"


# ---------------------------------------------------------------------------
# Daily check-in (logs/daily/YYYY-MM-DD.md + data/daily-checkins.jsonl)
# ---------------------------------------------------------------------------


class SorenessRegion(BaseModel):
    region: str
    level: int = Field(ge=0, le=10)


class CheckIn(BaseModel):
    date: date
    weight_kg: Optional[float] = None
    sleep_hours: float
    sleep_quality: int = Field(ge=1, le=10)
    energy: int = Field(ge=1, le=10)
    stress: int = Field(ge=1, le=10)
    soreness: list[SorenessRegion] = Field(default_factory=list)
    max_soreness: int = 0
    pain_flag: bool = False
    pain_description: str = ""
    motivation: int = Field(ge=1, le=10)
    available_time_min: int = 60
    schedule_constraints: str = ""
    steps_yesterday: Optional[int] = None
    nutrition_adherence: Optional[int] = Field(default=None, ge=1, le=10)
    note: str = ""


# ---------------------------------------------------------------------------
# Readiness (state/readiness.json)
# ---------------------------------------------------------------------------


class ReadinessScore(BaseModel):
    date: date
    status: ReadinessStatus
    score: int = Field(ge=0, le=100)
    reasons: list[str] = Field(default_factory=list)
    recommended_adjustments: list[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Workout log entry (logs/workouts/YYYY-MM-DD.md + data/workouts.jsonl)
# ---------------------------------------------------------------------------


class ExerciseSet(BaseModel):
    reps: Optional[int] = None
    load_kg: Optional[float] = None
    rpe: Optional[float] = None
    rir: Optional[int] = None
    note: str = ""


class ExerciseLog(BaseModel):
    name: str
    sets: list[ExerciseSet] = Field(default_factory=list)
    pain_during: int = Field(default=0, ge=0, le=10)
    form_note: str = ""
    substitution_for: str = ""
    skipped: bool = False


class WorkoutLog(BaseModel):
    date: date
    exercises: list[ExerciseLog] = Field(default_factory=list)
    session_duration_min: Optional[int] = None
    overall_difficulty: Optional[int] = Field(default=None, ge=1, le=10)
    raw_note: str = ""
    missed_work: str = ""


# ---------------------------------------------------------------------------
# Nutrition log (logs/nutrition/YYYY-MM-DD.md)
# ---------------------------------------------------------------------------


class NutritionLog(BaseModel):
    date: date
    calories: Optional[int] = None
    protein_g: Optional[float] = None
    carbs_g: Optional[float] = None
    fats_g: Optional[float] = None
    water_l: Optional[float] = None
    meals: int = 0
    adherence: Optional[int] = Field(default=None, ge=1, le=10)
    note: str = ""


# ---------------------------------------------------------------------------
# Body weight entry (data/bodyweight.jsonl)
# ---------------------------------------------------------------------------


class BodyWeightEntry(BaseModel):
    date: date
    weight_kg: float
    time_of_day: str = "morning"
