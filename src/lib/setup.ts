import { currentPlanPath, goalsPath, profilePath, coachRulesPath, coachNotesPath, writeMarkdown, settingsPath, writeJson, ensureExercisesSeeded } from "./storage.ts"
import type { CoachingStyle, Goal, NutritionMode, Settings, TrainingLevel } from "./types.ts"

export interface InitValues {
  name: string
  age: number
  sex: string
  height_cm: number
  weight_kg: number
  timezone: string
  primary_goal: Goal
  time_horizon_weeks: number
  training_level: TrainingLevel
  days_per_week: number
  session_length: number
  min_session: number
  equipment: string[]
  injuries: string
  avoided_movements: string
  nutrition_mode: NutritionMode
  calorie_target: number
  protein_target: number
  coaching_style: CoachingStyle
}

export async function initializeProfile(values: InitValues): Promise<void> {
  await writeMarkdown(profilePath(), renderProfile(values))
  await writeMarkdown(goalsPath(), renderGoals(values))
  await writeMarkdown(currentPlanPath(), renderCurrentPlan(values))
  await writeMarkdown(coachRulesPath(), renderCoachRules())
  await writeMarkdown(coachNotesPath(), renderCoachNotes(values.name))
  const settings: Settings = {
    name: values.name,
    openai_model: process.env.OPENAI_MODEL ?? "gpt-4o",
    nutrition_mode: values.nutrition_mode,
    timezone: values.timezone,
    forge_dir: ".",
    initialized: true,
    version: "0.2.0",
  }
  await writeJson(settingsPath(), settings)
  await ensureExercisesSeeded()
}

export function renderProfile(values: InitValues): string {
  return `# Profile

## Identity

- **Name:** ${values.name}
- **Age:** ${values.age}
- **Sex:** ${values.sex}
- **Height:** ${values.height_cm} cm
- **Timezone:** ${values.timezone}

## Training

- **Level:** ${values.training_level}
- **Equipment:** ${values.equipment.join(", ")}
- **Coaching style:** ${values.coaching_style}

## Health & Constraints

- **Current injuries/pain:** ${values.injuries}
- **Movements to avoid:** ${values.avoided_movements}

## Nutrition

- **Mode:** ${values.nutrition_mode}

## Medical Disclaimer

Forge is a coaching tool, not a medical service. Consult a licensed physician, physical therapist, or registered dietitian for medical, injury, or clinical nutrition concerns.
`
}

export function renderGoals(values: InitValues): string {
  const nutritionNote =
    values.nutrition_mode !== "none" && (values.calorie_target || values.protein_target)
      ? `- Daily calories: ${values.calorie_target || "coach estimate"}\n- Daily protein: ${values.protein_target || "coach estimate"} g\n`
      : ""

  return `# Goals

## Primary Goal

**${values.primary_goal}** — ${values.time_horizon_weeks}-week horizon.

## Success Metrics

- Training ${values.days_per_week}x/week with ≥ 80% completion rate.
- Progressive overload on main lifts over the block.
${nutritionNote}
## Non-Negotiables

- Avoid injury. Pain ≥ 4/10 during any movement → stop and substitute.
- Maintain training habit even during high-stress or low-energy weeks (minimum 30-min session).

## Tradeoffs

- Physique > pure strength numbers.
- Consistency > perfection.
`
}

export function renderCurrentPlan(values: InitValues): string {
  const hasBarbell = values.equipment.join(" ").toLowerCase().includes("barbell")
  const today = new Date().toISOString().slice(0, 10)

  const schedule =
    values.days_per_week >= 4
      ? `## Weekly Schedule

| Day       | Session              |
|-----------|----------------------|
| Monday    | Upper A (Push focus) |
| Tuesday   | Lower A (Squat focus)|
| Wednesday | Rest or light cardio |
| Thursday  | Upper B (Pull focus) |
| Friday    | Lower B (Hinge focus)|
| Sat/Sun   | Rest / active recovery |`
      : `## Weekly Schedule

| Day       | Session        |
|-----------|----------------|
| Monday    | Full Body A    |
| Wednesday | Full Body B    |
| Friday    | Full Body C    |
| Other     | Rest / cardio  |`

  const templates = values.days_per_week >= 4 ? upperLowerTemplates(hasBarbell) : fullBodyTemplates(hasBarbell)

  return `# Current Training Plan

## Block Info

- **Name:** Foundation Block 1
- **Started:** ${today}
- **Duration:** 8 weeks
- **Split:** ${values.days_per_week >= 4 ? "Upper/Lower 4-day split" : "Full-body 3-day split"}
- **Goal:** ${values.primary_goal}
- **Session length:** ${values.session_length} min (minimum ${values.min_session} min)

${schedule}

${templates}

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
`
}

function upperLowerTemplates(hasBarbell: boolean): string {
  const prefix = hasBarbell ? "Barbell " : "DB "
  return `## Day Templates

### Upper A — Push Focus
1. ${prefix}Bench Press — 3×6-8 @ RPE 7-8  rest 2-3 min
2. Incline DB Press — 3×10-12 @ RPE 7  rest 90 s
3. Cable Lateral Raise — 3×15-20 @ RPE 7  rest 60 s
4. Overhead Tricep Extension — 3×12-15 @ RPE 7  rest 60 s
5. Face Pull — 2×20 @ RPE 6  rest 60 s

### Lower A — Squat Focus
1. ${prefix}Squat — 3×5-6 @ RPE 7-8  rest 3 min
2. Romanian Deadlift — 3×10-12 @ RPE 7  rest 2 min
3. Leg Press — 3×12-15 @ RPE 7  rest 90 s
4. Leg Curl — 3×12-15 @ RPE 7  rest 60 s
5. Calf Raise — 3×15-20 @ RPE 6  rest 60 s

### Upper B — Pull Focus
1. ${prefix}Row — 3×8-10 @ RPE 7-8  rest 2-3 min
2. Lat Pulldown / Pull-Up — 3×8-12 @ RPE 7  rest 90 s
3. Face Pull — 2×20 @ RPE 6  rest 60 s
4. ${prefix}Overhead Press — 3×8-10 @ RPE 7  rest 2 min
5. Bicep Curl — 3×12-15 @ RPE 7  rest 60 s

### Lower B — Hinge Focus
1. ${hasBarbell ? "Deadlift" : "DB Romanian Deadlift"} — 3×5-6 @ RPE 7-8  rest 3 min
2. Bulgarian Split Squat — 3×10 each @ RPE 7  rest 90 s
3. Leg Extension — 3×15 @ RPE 6  rest 60 s
4. Hip Thrust — 3×12-15 @ RPE 7  rest 90 s
5. Standing Calf Raise — 3×15-20 @ RPE 6  rest 60 s
`
}

function fullBodyTemplates(hasBarbell: boolean): string {
  const prefix = hasBarbell ? "Barbell " : "DB "
  return `## Day Templates

### Full Body A
1. ${prefix}Squat — 3×6-8 @ RPE 7-8  rest 2-3 min
2. ${prefix}Bench Press — 3×8-10 @ RPE 7  rest 90 s
3. ${prefix}Row — 3×8-10 @ RPE 7  rest 90 s
4. DB Lateral Raise — 3×15 @ RPE 7  rest 60 s
5. Plank — 3×30-45 s

### Full Body B
1. ${hasBarbell ? "Deadlift" : "DB Romanian Deadlift"} — 3×5-6 @ RPE 7-8  rest 3 min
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
`
}

function renderCoachRules(): string {
  return `# Coach Rules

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
`
}

function renderCoachNotes(name: string): string {
  return `# Coach Notes

Ongoing observations about ${name}'s training and recovery patterns.

---

*Notes will be added automatically as patterns are observed.*
`
}
