"""Rule-based readiness scoring engine."""

from __future__ import annotations

from forge.models import CheckIn, ReadinessScore, ReadinessStatus


def score_readiness(checkin: CheckIn) -> ReadinessScore:
    """Compute a transparent readiness score from check-in data.

    Scoring philosophy:
    - Start at 100.
    - Deduct points for each meaningful negative signal.
    - A single concerning signal (e.g. 5.5h sleep, energy 3/10) should be
      enough to push the score into yellow territory.
    - Multiple compounding signals push toward red.

    Thresholds:
    - green: score >= 71  (execute as written)
    - yellow: 40 <= score < 71  (train with adjustments)
    - red: score < 40  (rest / recovery only)
    """
    score = 100
    reasons: list[str] = []
    adjustments: list[str] = []

    # --- Sleep duration ---
    if checkin.sleep_hours < 5:
        score -= 40
        reasons.append(f"very short sleep ({checkin.sleep_hours:.1f}h)")
        adjustments.append("consider rest or very light movement only")
    elif checkin.sleep_hours < 6:
        score -= 30
        reasons.append(f"sleep below 6 hours ({checkin.sleep_hours:.1f}h)")
        adjustments.append("reduce lower-body load 5–10%")
        adjustments.append("avoid PR attempts")
    elif checkin.sleep_hours < 7:
        score -= 7
        reasons.append(f"sleep slightly short ({checkin.sleep_hours:.1f}h)")

    # --- Sleep quality ---
    if checkin.sleep_quality <= 3:
        score -= 30
        reasons.append(f"poor sleep quality ({checkin.sleep_quality}/10)")
        adjustments.append("avoid maximal-effort work")
    elif checkin.sleep_quality <= 5:
        score -= 15
        reasons.append(f"below-average sleep quality ({checkin.sleep_quality}/10)")

    # --- Energy ---
    if checkin.energy <= 2:
        score -= 35
        reasons.append(f"very low energy ({checkin.energy}/10)")
        adjustments.append("shorten session or rest")
    elif checkin.energy <= 4:
        score -= 30
        reasons.append(f"low energy ({checkin.energy}/10)")
        adjustments.append("reduce session intensity")
    elif checkin.energy <= 6:
        score -= 8

    # --- Stress ---
    if checkin.stress >= 9:
        score -= 30
        reasons.append(f"very high stress ({checkin.stress}/10)")
        adjustments.append("prioritise stress-free movement; consider walk or mobility")
    elif checkin.stress >= 7:
        score -= 30
        reasons.append(f"high stress ({checkin.stress}/10)")
        adjustments.append("keep intensity moderate")

    # --- Soreness ---
    max_soreness = checkin.max_soreness
    if checkin.soreness:
        max_soreness = max(max_soreness, max(s.level for s in checkin.soreness))

    if max_soreness >= 8:
        score -= 35
        reasons.append(f"severe soreness ({max_soreness}/10)")
        adjustments.append("avoid training sore muscle groups; use unaffected-area session or rest")
    elif max_soreness >= 6:
        score -= 30
        reasons.append(f"high soreness ({max_soreness}/10)")
        adjustments.append("reduce volume for sore areas by 1–2 sets")
    elif max_soreness >= 4:
        score -= 15
        reasons.append(f"moderate soreness ({max_soreness}/10)")

    # --- Pain flag ---
    if checkin.pain_flag:
        score -= 40
        reasons.append(f"active pain: {checkin.pain_description or 'not specified'}")
        adjustments.append("avoid painful movements; substitute pain-free regressions")
        adjustments.append("if pain ≥ 4/10 during movement, stop and document")

    # --- Motivation ---
    if checkin.motivation <= 2:
        score -= 20
        reasons.append(f"very low motivation ({checkin.motivation}/10)")
        adjustments.append("shorten session; preserve the habit with minimum effective dose")
    elif checkin.motivation <= 4:
        score -= 8
        reasons.append(f"low motivation ({checkin.motivation}/10)")

    # --- Available time ---
    if checkin.available_time_min < 20:
        score -= 40
        reasons.append(f"very limited time ({checkin.available_time_min} min)")
        adjustments.append("use a 15–20 min express session or skip and redistribute")
    elif checkin.available_time_min < 35:
        score -= 30
        reasons.append(f"limited time ({checkin.available_time_min} min)")
        adjustments.append("use compressed session template (30 min)")
    elif checkin.available_time_min < 45:
        score -= 10
        reasons.append(f"slightly limited time ({checkin.available_time_min} min)")

    score = max(0, min(100, score))

    # Determine status
    if score >= 71:
        status = ReadinessStatus.green
    elif score >= 40:
        status = ReadinessStatus.yellow
    else:
        status = ReadinessStatus.red

    if not reasons:
        reasons = ["all systems nominal"]
    if not adjustments and status == ReadinessStatus.green:
        adjustments = ["execute plan as written; progress if criteria met"]

    return ReadinessScore(
        date=checkin.date,
        status=status,
        score=score,
        reasons=reasons,
        recommended_adjustments=adjustments,
    )
