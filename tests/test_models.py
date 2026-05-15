"""Tests for Pydantic models validation."""

from __future__ import annotations

from datetime import date

import pytest
from pydantic import ValidationError

from forge.models import (
    CheckIn,
    ExerciseLog,
    ExerciseSet,
    NutritionLog,
    Profile,
    ReadinessScore,
    ReadinessStatus,
    SorenessRegion,
    WorkoutLog,
)


class TestCheckInModel:
    def test_valid_checkin(self):
        c = CheckIn(
            date=date.today(),
            sleep_hours=7.0,
            sleep_quality=8,
            energy=7,
            stress=3,
            motivation=7,
            available_time_min=60,
        )
        assert c.sleep_quality == 8

    def test_quality_out_of_range(self):
        with pytest.raises(ValidationError):
            CheckIn(
                date=date.today(),
                sleep_hours=7.0,
                sleep_quality=11,  # > 10
                energy=7,
                stress=3,
                motivation=7,
                available_time_min=60,
            )

    def test_optional_weight(self):
        c = CheckIn(
            date=date.today(),
            sleep_hours=7.0,
            sleep_quality=8,
            energy=7,
            stress=3,
            motivation=7,
            available_time_min=60,
        )
        assert c.weight_kg is None


class TestReadinessScoreModel:
    def test_valid_score(self):
        r = ReadinessScore(
            date=date.today(),
            status=ReadinessStatus.green,
            score=85,
        )
        assert r.score == 85

    def test_score_out_of_range(self):
        with pytest.raises(ValidationError):
            ReadinessScore(
                date=date.today(),
                status=ReadinessStatus.green,
                score=101,
            )


class TestWorkoutLogModel:
    def test_empty_workout(self):
        w = WorkoutLog(date=date.today())
        assert w.exercises == []

    def test_workout_with_sets(self):
        sets = [ExerciseSet(reps=8, load_kg=100.0, rpe=7.5)]
        ex = ExerciseLog(name="Bench Press", sets=sets)
        w = WorkoutLog(date=date.today(), exercises=[ex])
        assert w.exercises[0].name == "Bench Press"
        assert w.exercises[0].sets[0].load_kg == 100.0
