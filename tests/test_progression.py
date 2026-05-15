"""Tests for the progression engine."""

from __future__ import annotations

import json
import os
import tempfile
from datetime import date
from pathlib import Path
from unittest.mock import patch

import pytest

from forge.progression import record_exercise, get_last_performance


@pytest.fixture
def tmp_forge_dir(tmp_path, monkeypatch):
    """Set FORGE_DIR to a temp directory for each test."""
    (tmp_path / "data").mkdir()
    monkeypatch.setenv("FORGE_DIR", str(tmp_path))
    return tmp_path


class TestProgressionRules:
    def test_progress_when_all_sets_hit_top(self, tmp_forge_dir):
        result = record_exercise(
            name="Bench Press",
            sets_completed=3,
            reps_achieved=[8, 8, 8],
            load_kg=80.0,
            rpe=7.5,
            rep_range_top=8,
            log_date=date(2026, 1, 1),
        )
        assert result["next_action"] == "progress"
        assert result["next_load_kg"] > 80.0

    def test_repeat_when_reps_not_hit(self, tmp_forge_dir):
        result = record_exercise(
            name="Bench Press",
            sets_completed=3,
            reps_achieved=[6, 7, 8],
            load_kg=80.0,
            rpe=8.0,
            rep_range_top=8,
            log_date=date(2026, 1, 1),
        )
        assert result["next_action"] == "repeat"
        assert result["next_load_kg"] == 80.0

    def test_regress_when_rpe_too_high(self, tmp_forge_dir):
        result = record_exercise(
            name="Squat",
            sets_completed=3,
            reps_achieved=[8, 8, 8],
            load_kg=100.0,
            rpe=10.0,
            rep_range_top=8,
            log_date=date(2026, 1, 1),
        )
        assert result["next_action"] == "regress"
        assert result["next_load_kg"] < 100.0

    def test_history_persists(self, tmp_forge_dir):
        record_exercise(
            name="Deadlift",
            sets_completed=3,
            reps_achieved=[5, 5, 5],
            load_kg=120.0,
            rpe=7.0,
            rep_range_top=5,
            log_date=date(2026, 1, 1),
        )
        last = get_last_performance("Deadlift")
        assert last is not None
        assert last["load_kg"] == 120.0

    def test_no_history_returns_none(self, tmp_forge_dir):
        assert get_last_performance("Unknown Exercise") is None

    def test_increment_smaller_for_light_loads(self, tmp_forge_dir):
        result = record_exercise(
            name="Lateral Raise",
            sets_completed=3,
            reps_achieved=[15, 15, 15],
            load_kg=12.0,
            rpe=7.0,
            rep_range_top=15,
            log_date=date(2026, 1, 1),
        )
        assert result["next_action"] == "progress"
        # Light load (<80kg) uses 2.5kg increment
        assert result["next_load_kg"] == 14.5
