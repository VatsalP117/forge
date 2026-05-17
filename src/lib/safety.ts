import type { CheckIn, ReadinessScore, WorkoutLog } from "./types.ts"

export type SafetySeverity = "warn" | "block"

export interface SafetyViolation {
  code: string
  severity: SafetySeverity
  message: string
  remedy: string
}

export class SafetyEnforcer {
  assessCheckin(checkin: CheckIn): SafetyViolation[] {
    const violations: SafetyViolation[] = []
    const redFlagText = [checkin.pain_description, checkin.note].join(" ").toLowerCase()

    if (checkin.pain_flag) {
      violations.push({
        code: "active-pain",
        severity: checkin.max_soreness >= 4 ? "block" : "warn",
        message: `Pain reported: ${checkin.pain_description || "unspecified pain"}.`,
        remedy: "Avoid painful movements and switch to pain-free training or recovery work.",
      })
    }

    if (/(chest pain|faint|shortness of breath|numb|tingling|radiating|deformity|cannot bear weight|disordered eating)/.test(redFlagText)) {
      violations.push({
        code: "medical-red-flag",
        severity: "block",
        message: "Potential red-flag symptom reported.",
        remedy: "Stop training and seek professional care instead of a coaching recommendation.",
      })
    }

    if (checkin.available_time_min === 0) {
      violations.push({
        code: "no-training-time",
        severity: "warn",
        message: "No training time available today.",
        remedy: "Use a recovery day or a brief walk instead of forcing a workout.",
      })
    }

    return violations
  }

  assessWorkout(workout: WorkoutLog): SafetyViolation[] {
    const violations: SafetyViolation[] = []
    const combinedText = [workout.raw_note, workout.missed_work, ...workout.exercises.map((exercise) => `${exercise.form_note} ${exercise.name}`)]
      .join(" ")
      .toLowerCase()

    for (const exercise of workout.exercises) {
      if (exercise.pain_during >= 6) {
        violations.push({
          code: "severe-pain-during-workout",
          severity: "block",
          message: `${exercise.name} caused severe pain (${exercise.pain_during}/10).`,
          remedy: "Stop the movement and treat this as a medical or rehab decision, not normal progression.",
        })
      } else if (exercise.pain_during >= 4) {
        violations.push({
          code: "pain-during-workout",
          severity: "warn",
          message: `${exercise.name} caused pain (${exercise.pain_during}/10).`,
          remedy: "Regress or substitute this movement next session and record the trigger.",
        })
      }
    }

    if (/(radiating|numb|tingling|sharp pain|faint|chest pain)/.test(combinedText)) {
      violations.push({
        code: "medical-red-flag",
        severity: "block",
        message: "Workout log mentions a red-flag symptom.",
        remedy: "Stop training and seek professional care.",
      })
    }

    return violations
  }

  assessRecommendation(readiness: ReadinessScore, recommendation: string): SafetyViolation[] {
    const violations: SafetyViolation[] = []
    const normalized = recommendation.toLowerCase()

    if (readiness.status === "red" && /(pr|maximal|amrap|rpe 9|rpe 10|heavy squat|heavy deadlift|heavy bench)/.test(normalized)) {
      violations.push({
        code: "red-readiness-overreach",
        severity: "block",
        message: "The recommendation exceeds the allowed effort for a red-readiness day.",
        remedy: "Replace the session with recovery, mobility, easy cardio, or a very light technique session.",
      })
    }

    if (/(medication|prescription|diagnose|diagnosis)/.test(normalized)) {
      violations.push({
        code: "medical-scope",
        severity: "block",
        message: "The recommendation drifts into medical advice.",
        remedy: "Keep the output in coaching scope and refer the user to a clinician for diagnosis or medication questions.",
      })
    }

    return violations
  }

  render(violations: SafetyViolation[]): string {
    if (violations.length === 0) return ""
    return [
      "Safety:",
      ...violations.map((violation) => `- [${violation.severity.toUpperCase()}] ${violation.message} ${violation.remedy}`),
    ].join("\n")
  }
}
