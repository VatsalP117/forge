"""Tests for body weight trend computation."""

from __future__ import annotations

from datetime import date
from pathlib import Path

import pytest

from forge.models import BodyWeightEntry
from forge.storage import append_jsonl


@pytest.fixture
def tmp_forge_dir(tmp_path, monkeypatch):
    (tmp_path / "data").mkdir()
    (tmp_path / "state").mkdir()
    monkeypatch.setenv("FORGE_DIR", str(tmp_path))
    return tmp_path


def add_weights(tmp_path, weights: list[tuple[date, float]]) -> None:
    from forge.storage import bodyweight_jsonl_path
    for d, w in weights:
        append_jsonl(bodyweight_jsonl_path(), BodyWeightEntry(date=d, weight_kg=w))


class TestTrends:
    def test_no_data(self, tmp_forge_dir):
        from forge.trends import compute_trend
        result = compute_trend()
        assert result["status"] == "no_data"

    def test_single_entry(self, tmp_forge_dir):
        from forge.trends import compute_trend
        add_weights(tmp_forge_dir, [(date(2026, 1, 1), 80.0)])
        result = compute_trend()
        assert result["current_ema_kg"] == 80.0

    def test_downward_trend(self, tmp_forge_dir):
        from forge.trends import compute_trend
        weights = [(date(2026, 1, 1) + __import__('datetime').timedelta(days=i), 80.0 - i * 0.15) for i in range(14)]
        add_weights(tmp_forge_dir, weights)
        result = compute_trend()
        assert result["week_change_kg"] is not None
        assert result["week_change_kg"] < 0

    def test_stall_detection(self, tmp_forge_dir):
        from forge.trends import compute_trend
        # 14 identical weights — should trigger stall
        weights = [(date(2026, 1, 1) + __import__('datetime').timedelta(days=i), 75.0) for i in range(15)]
        add_weights(tmp_forge_dir, weights)
        result = compute_trend()
        assert result["stalled_14d"] is True

    def test_not_stalled_on_consistent_loss(self, tmp_forge_dir):
        from forge.trends import compute_trend
        weights = [(date(2026, 1, 1) + __import__('datetime').timedelta(days=i), 80.0 - i * 0.2) for i in range(15)]
        add_weights(tmp_forge_dir, weights)
        result = compute_trend()
        assert result["stalled_14d"] is False
