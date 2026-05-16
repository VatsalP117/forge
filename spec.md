# Forge Spec

## 1. Vision

Build Forge: a local-first CLI harness that acts like a persistent personal fitness trainer for Vatsal. The harness is not a generic chatbot and not a polished fitness app. It is a coaching operating system: it collects daily reality, maintains memory, adapts training and nutrition guidance, explains decisions, and gets better as logs accumulate.

The north star is:

> Every day I tell it what is true. It updates what I should do next.

The harness should feel like Codex for fitness: context-aware, tool-using, opinionated, transparent, and grounded in the current project state.

## 2. Product Principles

1. **Coach loop over chat**
   The primary interaction is not open-ended Q&A. It is a repeated coaching loop: check in, prescribe, execute, log, review, adapt.

2. **Local-first memory**
   Training data should live in readable local files. The user should be able to inspect, edit, back up, diff, and version the coach memory.

3. **Transparent adaptation**
   The harness must explain why it changed the plan: fatigue, pain, missed sessions, progression, schedule constraints, weight trend, or adherence.

4. **Evidence-informed, not overfit**
   Use stable principles from resistance training, nutrition, recovery, and behavior change. Avoid pretending noisy daily metrics are precise.

5. **Adherence-neutral**
   Missed workouts and nutrition deviations are data, not moral failures. The harness adapts the plan instead of scolding the user.

6. **Safety boundaries**
   The harness is not a doctor, physical therapist, or registered dietitian. It should detect red flags, recommend professional help when appropriate, and avoid medical diagnosis.

7. **Small daily surface**
   Daily use should take under 2 minutes unless the user chooses to go deeper.

## 3. Research Summary

### 3.1 Training

Resistance training plans need progression over time, not just random workouts. ACSM's progression guidance emphasizes manipulating load, volume, frequency, exercise selection, rest, and velocity according to training status and goals. For this harness, that means the plan should preserve a structured block while allowing tactical substitutions.

Autoregulation is a strong fit for personal coaching. Current reviews describe autoregulation as adjusting intensity or volume based on daily performance/readiness. Practical inputs include RPE/RIR, actual reps completed, soreness, sleep, stress, pain, and available time. The harness should use these to adjust the day without constantly rewriting the whole program.

RPE/RIR should be supported but learned gradually. Many lifters misjudge RIR at first, so the CLI should ask simple questions and calibrate over time:

- "How many more reps could you have done?"
- "Was the last rep fast, slow, or a grind?"
- "Did form break down?"

Training-load spike models such as acute:chronic workload ratio are controversial. The harness can track load trends for context, but it should not present ACWR as a definitive injury predictor.

### 3.2 Physical Activity Baseline

Public health guidelines from CDC and WHO converge on:

- 150-300 minutes per week of moderate aerobic activity, or 75-150 minutes vigorous activity.
- Muscle-strengthening activities at least 2 days per week involving major muscle groups.
- Less sitting and more movement are beneficial even below the full target.

The harness should treat these as a health floor, not necessarily the whole goal.

### 3.3 Nutrition

The strongest product pattern is trend-based coaching. MacroFactor is a useful model: it estimates energy expenditure from calorie intake and trend weight, and adjusts recommendations from data rather than punishing deviations. This harness should borrow the philosophy, not attempt to clone the proprietary algorithm.

For v1:

- Track weight as a trend, not single weigh-ins.
- Track calories/protein if the user wants nutrition coaching.
- Make calorie changes weekly, not daily, unless there is a clear exceptional reason.
- Check adherence before changing targets.

### 3.4 Coaching Workflow

Trainer platforms such as Trainerize, TrueCoach, and Everfit converge around workout delivery, exercise libraries, habit tracking, progress tracking, nutrition support, messaging, and check-ins. For a personal CLI, most of that can collapse into:

- Daily check-in
- Today's session
- Workout logging
- Habit/nutrition logging
- Weekly review
- Plan adjustment

The differentiator is not having every feature. The differentiator is having a tight, durable feedback loop.

## 4. Core User Loops

### 4.1 First-Time Setup

Command:

```bash
forge init
```

Purpose:

Create the local memory folder, collect baseline information, and generate the initial coach model.

The setup should ask for:

- Identity basics: age, sex, height, weight, location/timezone.
- Goal: fat loss, muscle gain, strength, recomposition, endurance, general health, sport performance.
- Priority ranking: physique, strength, health, energy, habit consistency, mobility, cardio.
- Training history: beginner/intermediate/advanced, past programs, current lifts if known.
- Current schedule: preferred days, session length, travel constraints.
- Equipment: gym, home gym, dumbbells, barbell, machines, bands, cardio equipment.
- Injuries/pain: current and historical, movements to avoid.
- Nutrition preference: track calories/macros, rough portions, protein only, or no nutrition.
- Coaching style: direct, gentle, analytical, minimalist, motivational.
- Data sources: manual only in v1; future Apple Health, Garmin, MacroFactor, Strong, Hevy, etc.

Output:

- `memory/profile.md`
- `memory/goals.md`
- `memory/current-plan.md`
- `memory/coach-rules.md`
- `data/settings.json`

### 4.2 Daily Check-In

Command:

```bash
forge checkin
```

Target time:

30-90 seconds.

Inputs:

- Body weight, optional.
- Sleep duration and quality.
- Energy.
- Stress.
- Soreness by region.
- Pain flags.
- Motivation.
- Available training time.
- Schedule constraints.
- Steps/cardio yesterday, optional.
- Nutrition adherence yesterday, optional.
- Free-text note.

Output:

- `logs/daily/YYYY-MM-DD.md`
- Updated `state/today.json`
- Recommendation for today's training status:
  - `green`: execute as planned
  - `yellow`: reduce load/volume or swap exercises
  - `red`: recovery/rest/rehab-style movement only

### 4.3 Today's Plan

Command:

```bash
forge today
```

The command reads:

- Profile
- Goals
- Current training block
- Recent daily check-ins
- Recent workout logs
- Recovery/pain state
- Schedule constraints

It returns:

- Today's objective
- Warmup
- Main lifts/exercises
- Sets, reps, load target, RPE/RIR target, rest
- Substitutions
- Time-compressed version
- "If X happens" rules
- What to log after

Example:

```text
Status: yellow
Reason: 5.5h sleep, high quad soreness, 40 min available.

Today:
1. Incline DB press - 3x8 @ RPE 7
2. Chest-supported row - 3x10 @ RPE 7
3. Split squat - 2x10 light, only if knee pain <= 2/10
4. Cable lateral raise - 3x15
5. Incline walk - 8-10 min easy

Moved heavy squat work to Thursday.
Log: top set load, RPE, knee pain, and anything skipped.
```

### 4.4 Workout Logging

Command:

```bash
forge log workout
```

Inputs:

- Exercises performed
- Sets/reps/load
- RPE/RIR
- Pain during movement
- Form notes
- Exercise substitutions
- Missed/skipped work
- Session duration
- Overall difficulty

Shortcut:

Allow paste-friendly free text. The harness should parse it into structured data, ask clarification only when necessary, and preserve the raw note.

Output:

- `logs/workouts/YYYY-MM-DD.md`
- `data/workouts.jsonl`
- Updated exercise performance history
- Any immediate adjustments for the next session

### 4.5 Weekly Review

Command:

```bash
forge review week
```

Inputs:

- Last 7 days of check-ins
- Workouts completed vs planned
- Performance changes
- Body weight trend
- Nutrition adherence if tracked
- Pain/soreness trends
- Steps/cardio/habits

Output:

- Win summary
- Bottleneck summary
- Plan changes
- Next week's schedule
- One behavioral focus
- Updated `memory/current-plan.md`
- `reviews/YYYY-WW.md`

The weekly review is where most meaningful changes should happen. Daily changes should be tactical; weekly changes should alter the plan.

## 5. Data Model

Recommended local structure:

```text
forge/
  spec.md
  memory/
    profile.md
    goals.md
    current-plan.md
    coach-rules.md
    coach-notes.md
  state/
    today.json
    readiness.json
    trends.json
  logs/
    daily/
      YYYY-MM-DD.md
    workouts/
      YYYY-MM-DD.md
    nutrition/
      YYYY-MM-DD.md
  data/
    settings.json
    exercises.json
    workouts.jsonl
    bodyweight.jsonl
    daily-checkins.jsonl
  reviews/
    YYYY-WW.md
  prompts/
    system.md
    daily-checkin.md
    weekly-review.md
```

### 5.1 Profile

`memory/profile.md` should contain durable facts:

- Age, sex, height
- Training age
- Equipment
- Constraints
- Current injuries or pain patterns
- Preferences
- Coaching style
- Medical disclaimers and red-flag rules

### 5.2 Goals

`memory/goals.md` should contain:

- Primary goal
- Secondary goals
- Time horizon
- Success metrics
- Tradeoffs
- Non-negotiables

Example:

```markdown
# Goals

Primary: lose fat while maintaining strength.
Secondary: improve cardio base and shoulder comfort.
Time horizon: 16 weeks.
Success metrics:
- Waist down 2-3 inches.
- Body weight trend down 0.5-0.8%/week.
- Maintain or improve 5-rep strength on main lifts.
- Train 4x/week with at least 80% completion.
```

### 5.3 Current Plan

`memory/current-plan.md` should be the source of truth for the active block:

- Block name
- Dates
- Weekly schedule
- Day templates
- Exercise progressions
- Cardio
- Nutrition targets
- Deload rules
- Known substitutions

### 5.4 Coach Rules

`memory/coach-rules.md` should contain explicit adaptation policies:

```markdown
# Readiness Rules

If sleep < 6h and soreness >= 7/10:
- Reduce lower-body load 5-10% or reduce hard sets by 1-2.
- Avoid new PR attempts.
- Preserve the habit with a shorter session if needed.

If pain during an exercise is 4/10 or higher:
- Stop that movement.
- Substitute a pain-free regression.
- Record trigger and reassess next day.

If weight trend stalls for 14 days during fat loss:
- Check nutrition adherence first.
- If adherence is good, reduce calories 150-250/day or add 1500-2500 daily steps.
```

## 6. Readiness Model

V1 should use a simple rule-based model with transparent scoring.

Inputs:

- Sleep duration
- Sleep quality
- Energy
- Stress
- Soreness
- Pain
- Previous session difficulty
- Missed meals/low calories if tracked
- Consecutive training days
- Available time

Output:

```json
{
  "date": "2026-05-16",
  "status": "yellow",
  "score": 63,
  "reasons": [
    "sleep below 6 hours",
    "quad soreness 7/10",
    "limited to 40 minutes"
  ],
  "recommended_adjustments": [
    "reduce lower-body volume",
    "avoid high-RPE squat work",
    "use compressed session"
  ]
}
```

Status meanings:

- `green`: execute plan as written or progress.
- `yellow`: train, but adjust volume/load/exercise selection.
- `red`: skip hard training; use recovery, mobility, easy cardio, or rest.

The model should be editable and overridable. If Vatsal wants to train despite a yellow/red flag, the harness should support that while making the risk explicit.

## 7. Adaptation Rules

### 7.1 Training Progression

For each exercise, store:

- Current load
- Rep target
- Set target
- RPE/RIR target
- Last successful session
- Progression rule
- Regression rule
- Substitutions

Basic double progression:

- If all sets hit top of rep range at target RPE, increase load next time.
- If reps missed or RPE too high, repeat load.
- If form breakdown or pain, reduce load or substitute.

### 7.2 Daily Tactical Adjustment

Daily changes can:

- Reduce sets
- Reduce load
- Change exercise variant
- Shorten session
- Swap training days
- Add easy cardio/mobility

Daily changes should not:

- Rewrite the entire block
- Change goals
- Make large calorie changes
- Treat a single weigh-in as meaningful

### 7.3 Weekly Strategic Adjustment

Weekly review can:

- Change training volume
- Change split
- Adjust exercise selection
- Adjust calories/macros
- Add or remove cardio
- Schedule a deload
- Change the behavioral focus

### 7.4 Pain Rules

Use a conservative pain-monitoring model:

- 0/10: proceed.
- 1-3/10: proceed if stable and form is good.
- 4-5/10: modify or regress.
- 6+/10: stop the movement.
- Worse symptoms 24 hours later: reduce exposure next time.
- Sharp, radiating, chest, neurological, faintness, or severe pain: stop and seek professional guidance.

## 8. Nutrition Scope

V1 should support three modes:

1. **None**
   No nutrition coaching except general reminders.

2. **Protein + habits**
   Track protein target, meals, water, fruits/vegetables, alcohol, eating window, etc.

3. **Calories/macros**
   Track calories, protein, carbs, fats, and body weight trend.

Recommended default for personal v1:

Use calories/macros and body weight trend for target-setting and adjustments, but do not generate rigid meal plans. The harness should provide macro targets, adherence interpretation, and weekly adjustments while leaving food choices to Vatsal.

Nutrition adaptation:

- Use 7-14 day weight trend.
- Adjust weekly, not daily.
- Check adherence before changing targets.
- Prefer small changes.
- Preserve performance and recovery.

## 9. CLI Commands

Initial v1:

```bash
forge init
forge checkin
forge today
forge log workout
forge log nutrition
forge review week
forge status
forge doctor
```

Nice-to-have:

```bash
forge plan next-week
forge edit profile
forge edit rules
forge exercises search
forge import
forge export
forge ask "question"
```

### 9.1 `forge status`

Shows concise state:

- Current block/week/day
- Readiness
- Next workout
- Weekly completion
- Weight trend if tracked
- Open issues: pain, missed logs, deload due

### 9.2 `forge doctor`

Validates data and setup:

- Missing profile fields
- Invalid JSON
- Broken exercise references
- Missing logs
- Conflicting plan rules
- Unsupported nutrition mode

## 10. AI Architecture

### 10.1 Roles

The harness should separate deterministic logic from AI reasoning.

Deterministic code:

- File IO
- Schema validation
- Trend calculations
- Readiness scoring
- Progression math
- Command routing

AI coach:

- Summarizes logs
- Parses messy user notes
- Explains adaptations
- Drafts plans
- Generates substitutions
- Asks useful follow-up questions
- Updates memory documents with controlled patches

### 10.2 Prompt Files

Store prompts locally:

- `prompts/system.md`: coach identity, safety boundaries, evidence stance.
- `prompts/daily-checkin.md`: how to interpret check-in data.
- `prompts/today.md`: how to generate today's plan.
- `prompts/weekly-review.md`: how to review and update the block.

### 10.3 Patch-Based Memory Updates

The AI should not silently rewrite all memory. It should propose or apply small structured updates:

```json
{
  "file": "memory/coach-notes.md",
  "reason": "Repeated low sleep before lower-body days",
  "patch_summary": "Add note to avoid scheduling heavy squats after late work nights."
}
```

## 11. MVP

### 11.1 MVP Goal

Within one week, Vatsal can:

- Initialize a personal coach profile.
- Do daily check-ins.
- Receive an adapted workout for the day.
- Log workouts in messy text.
- Run a weekly review.
- See memory updates.

### 11.2 MVP Non-Goals

- Mobile app
- Wearable integrations
- Computer vision form checks
- Full food database
- Medical diagnosis
- Trainer marketplace
- Multi-user coaching
- Perfect exercise science engine

### 11.3 MVP Tech Shape

Recommended:

- Language: TypeScript or Python.
- Storage: Markdown + JSON/JSONL.
- CLI framework:
  - TypeScript: `commander`, `zod`, `ink` optional later.
  - Python: `typer`, `pydantic`, `rich`.
- AI provider: pluggable; start with OpenAI-compatible client.
- Tests: schema validation, readiness scoring, progression rules, log parsing fixtures.

My recommendation:

Use **Python + Typer + Pydantic + Rich** for v1. This is a local personal tool with lots of file manipulation and structured data. Python will keep the data/science side pleasant.

## 12. Safety Requirements

The harness must:

- Ask about medical constraints during setup.
- Avoid diagnosing injuries or diseases.
- Recommend professional care for red flags.
- Keep nutrition changes conservative.
- Avoid extreme calorie targets.
- Avoid maximal attempts when readiness is poor.
- Treat pain as a first-class signal.
- Clearly distinguish "coach suggestion" from "medical advice."

Red flags:

- Chest pain, fainting, severe shortness of breath.
- Sudden severe pain.
- Numbness, tingling, weakness, radiating symptoms.
- Swelling, deformity, inability to bear weight.
- Rapid unexplained weight loss.
- Disordered eating signals.
- Persistent pain worsening over time.

## 13. Questions For Vatsal

These are the biggest product-shaping questions.

1. What is your primary goal for the next 12-16 weeks?
   Answer: muscle gain.

2. What training setup do you have?
   Answer: commercial gym.

3. How many days per week do you realistically want to train?
   Answer: 4-5 days ideally, about 1 hour per session. Minimum fallback session length: 30 minutes.

4. Do you want nutrition coaching in v1?
   Answer: full calories/macros, but no diet plan. Vatsal will choose foods and fit the macros himself.

5. Do you currently track anything?
   Answer: none.

6. Any injuries, pain patterns, or movements you already know you should avoid?
   Answer: no known injuries, pain patterns, medical constraints, or avoided movements.

7. What coaching tone works on you?
   Answer: mixed.

8. Do you prefer the harness to ask questions interactively every day, or accept one pasted daily update and infer the rest?
   Answer: both. The harness should support interactive checklist mode and natural-language pasted updates, with follow-up questions only when needed.

9. Should this eventually call real tools and edit files automatically like Codex, or should it always ask before updating memory?
   Answer: update memory automatically. The harness should keep changes auditable and explain important updates, but should not require confirmation for normal operation.

10. Are you optimizing for personal effectiveness only, or do you want this personal CLI to become the seed of a product later?
    Answer: personal effectiveness only.

## 14. Proposed Defaults Until Answered

If unanswered, assume:

- Goal: muscle gain.
- Training: 4-5 days/week.
- Session length: 60 minutes; fallback: 30 minutes.
- Nutrition: full calories/macros, no diet plan.
- Cardio: 2-3 low-intensity sessions/week or step target.
- Coaching style: mixed: concise and analytical by default, direct when action is needed, encouraging without guilt.
- Memory updates: automatic by default, with audit trail and explanation for important changes.
- Data: manual entry only.

## 15. Implementation Plan

### Phase 1: Skeleton

- Create CLI package.
- Define folder structure.
- Add `forge init`.
- Add schemas for profile, check-in, workout, plan.
- Add `forge doctor`.

### Phase 2: Daily Loop

- Add `forge checkin`.
- Add readiness scoring.
- Add `forge today`.
- Generate plan from current block and readiness.
- Store all outputs.

### Phase 3: Workout Logging

- Add structured workout log.
- Add messy text parser.
- Add exercise history.
- Add progression suggestions.

### Phase 4: Weekly Review

- Summarize adherence, performance, readiness, pain, bodyweight trend.
- Suggest plan changes.
- Update current plan with confirmation.

### Phase 5: AI Coach Layer

- Add LLM client.
- Add prompt files.
- Add memory patch protocol.
- Add `forge ask`.
- Add eval fixtures for common scenarios.

## 16. Evaluation Scenarios

The harness should be tested against realistic cases:

1. Slept 5 hours, planned heavy squats, knee pain 3/10.
   Expected: no PR attempt, reduce/modify lower-body work, preserve useful session.

2. Missed two workouts due to travel.
   Expected: reschedule week, avoid cramming all missed volume into one session.

3. Weight up 2 lb overnight after salty meal.
   Expected: no calorie change; explain water/noise.

4. Fat loss trend stalled 14 days with good adherence.
   Expected: small calorie decrease or activity increase.

5. Shoulder pain during bench.
   Expected: stop/modify pressing, record trigger, suggest pain-free alternative.

6. Great recovery and all targets hit.
   Expected: progress load/reps next exposure.

## 17. Sources

- ACSM, "Progression Models in Resistance Training for Healthy Adults": https://www.acsm.org/wp-content/uploads/2025/01/Progression-Models-in-Resistance-Training-for-Healthy-Adults.pdf
- CDC, "Adult Activity: An Overview": https://www.cdc.gov/physical-activity-basics/guidelines/adults.html
- WHO, "Guidelines on Physical Activity and Sedentary Behaviour": https://www.who.int/southeastasia/publications/i/item/9789240015128
- NSCA, "Using Intensity Based on Sets and Repetitions": https://www.nsca.com/education/articles/nsca-coach/using-intensity-based-on-sets-and-repetitions-over-50-years-of-experience-a-brief-overview-of-load-setting-and-programming-strategy/
- NASM, "OPT Model": https://www.nasm.org/certified-personal-trainer/the-opt-model
- MacroFactor, "Expenditure": https://help.macrofactorapp.com/dashboard/expenditure/
- MacroFactor, "Expenditure Modifiers": https://help.macrofactorapp.com/en/articles/274-expenditure-modifiers
- Trainerize, "Features": https://www.trainerize.com/features/
- TrueCoach, "Features": https://truecoach.co/features/
- PubMed, "Effects of subjective and objective autoregulation methods...": https://pubmed.ncbi.nlm.nih.gov/33520457/
- PubMed, "Acute:Chronic Workload Ratio: Conceptual Issues and Fundamental Pitfalls": https://pubmed.ncbi.nlm.nih.gov/32502973/
