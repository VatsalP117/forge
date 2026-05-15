"""Tests for the readiness scoring engine."""

from __future__ import annotations

from datetime import date

import pytest

from forge.models import CheckIn, ReadinessStatus, SorenessRegion
from forge.readiness import score_readiness


def make_checkin(**kwargs) -> CheckIn:
    defaults = {
        "date": date.today(),
        "sleep_hours": 7.5,
        "sleep_quality": 8,
        "energy": 8,
        "stress": 3,
        "soreness": [],
        "max_soreness": 0,
        "pain_flag": False,
        "pain_description": "",
        "motivation": 8,
        "available_time_min": 60,
    }
    defaults.update(kwargs)
    return CheckIn(**defaults)


class TestReadinessGreen:
    def test_perfect_inputs(self):
        r = score_readiness(make_checkin())
        assert r.status == ReadinessStatus.green
        assert r.score >= 70

    def test_adequate_sleep_and_good_metrics(self):
        r = score_readiness(make_checkin(sleep_hours=7.0, sleep_quality=7, energy=7))
        assert r.status == ReadinessStatus.green


class TestReadinessYellow:
    def test_short_sleep(self):
        r = score_readiness(make_checkin(sleep_hours=5.5))
        assert r.status == ReadinessStatus.yellow
        assert any("sleep" in reason for reason in r.reasons)

    def test_high_soreness(self):
        soreness = [SorenessRegion(region="quads", level=6)]
        r = score_readiness(make_checkin(soreness=soreness))
        assert r.status == ReadinessStatus.yellow

    def test_low_energy(self):
        r = score_readiness(make_checkin(energy=3))
        assert r.status == ReadinessStatus.yellow

    def test_limited_time(self):
        r = score_readiness(make_checkin(available_time_min=30))
        assert r.status == ReadinessStatus.yellow

    def test_high_stress(self):
        r = score_readiness(make_checkin(stress=8))
        assert r.status == ReadinessStatus.yellow


class TestReadinessRed:
    def test_very_short_sleep_and_high_soreness(self):
        soreness = [SorenessRegion(region="legs", level=8)]
        r = score_readiness(
            make_checkin(sleep_hours=4.5, sleep_quality=3, energy=2, soreness=soreness)
        )
        assert r.status == ReadinessStatus.red

    def test_pain_flag_with_poor_readiness(self):
        r = score_readiness(
            make_checkin(
                sleep_hours=4.5,
                sleep_quality=3,
                energy=2,
                stress=9,
                pain_flag=True,
                pain_description="sharp knee pain",
            )
        )
        assert r.status == ReadinessStatus.red

    def test_multiple_bad_signals(self):
        r = score_readiness(
            make_checkin(
                sleep_hours=4.0,
                sleep_quality=2,
                energy=1,
                stress=9,
                motivation=1,
                available_time_min=15,
            )
        )
        assert r.status == ReadinessStatus.red


class TestReadinessDetails:
    def test_reasons_populated(self):
        r = score_readiness(make_checkin(sleep_hours=5.5))
        assert len(r.reasons) > 0

    def test_adjustments_on_yellow(self):
        r = score_readiness(make_checkin(sleep_hours=5.5))
        assert r.status == ReadinessStatus.yellow
        assert len(r.recommended_adjustments) > 0

    def test_pain_in_reasons(self):
        r = score_readiness(
            make_checkin(pain_flag=True, pain_description="lower back ache")
        )
        assert any("pain" in reason.lower() for reason in r.reasons)

    def test_score_bounds(self):
        r = score_readiness(
            make_checkin(
                sleep_hours=3.0,
                sleep_quality=1,
                energy=1,
                stress=10,
                motivation=1,
                available_time_min=5,
                pain_flag=True,
            )
        )
        assert 0 <= r.score <= 100

    def test_soreness_from_list(self):
        soreness = [
            SorenessRegion(region="chest", level=3),
            SorenessRegion(region="quads", level=7),
        ]
        r = score_readiness(make_checkin(soreness=soreness))
        assert any("soreness" in reason for reason in r.reasons)
