export const goals = [
  "muscle_gain",
  "fat_loss",
  "strength",
  "recomposition",
  "endurance",
  "general_health",
  "sport_performance",
] as const

export type Goal = (typeof goals)[number]

export const trainingLevels = ["beginner", "intermediate", "advanced"] as const
export type TrainingLevel = (typeof trainingLevels)[number]

export const nutritionModes = ["none", "protein_habits", "calories_macros"] as const
export type NutritionMode = (typeof nutritionModes)[number]

export const coachingStyles = ["direct", "gentle", "analytical", "minimalist", "motivational", "mixed"] as const
export type CoachingStyle = (typeof coachingStyles)[number]

export const readinessStatuses = ["green", "yellow", "red"] as const
export type ReadinessStatus = (typeof readinessStatuses)[number]

export interface Settings {
  name: string
  openai_model: string
  nutrition_mode: NutritionMode
  timezone: string
  forge_dir: string
  initialized: boolean
  version: string
}

export interface SorenessRegion {
  region: string
  level: number
}

export interface CheckIn {
  date: string
  weight_kg?: number
  sleep_hours: number
  sleep_quality: number
  energy: number
  stress: number
  soreness: SorenessRegion[]
  max_soreness: number
  pain_flag: boolean
  pain_description: string
  motivation: number
  available_time_min: number
  schedule_constraints: string
  steps_yesterday?: number
  nutrition_adherence?: number
  note: string
}

export interface ReadinessScore {
  date: string
  status: ReadinessStatus
  score: number
  reasons: string[]
  recommended_adjustments: string[]
}

export interface ExerciseSet {
  reps?: number
  load_kg?: number
  rpe?: number
  rir?: number
  note: string
}

export interface ExerciseLog {
  name: string
  sets: ExerciseSet[]
  pain_during: number
  form_note: string
  substitution_for: string
  skipped: boolean
}

export interface WorkoutLog {
  date: string
  exercises: ExerciseLog[]
  session_duration_min?: number
  overall_difficulty?: number
  raw_note: string
  missed_work: string
}

export interface NutritionLog {
  date: string
  calories?: number
  protein_g?: number
  carbs_g?: number
  fats_g?: number
  water_l?: number
  meals: number
  adherence?: number
  note: string
}

export interface BodyWeightEntry {
  date: string
  weight_kg: number
  time_of_day: string
}

export interface ExerciseHistoryEntry {
  date: string
  sets: number
  reps: number[]
  load_kg: number
  rpe?: number
  next_action: "progress" | "repeat" | "regress"
  next_load_kg: number
  summary: string
}

export interface ExerciseLibraryEntry {
  id: string
  name: string
  category: string
  primary_muscles: string[]
  secondary_muscles: string[]
  equipment: string[]
  movement_pattern: string
  substitutions: string[]
}

export interface ParsedCheckInInput {
  weight_kg?: number
  sleep_hours: number
  sleep_quality: number
  energy: number
  stress: number
  soreness: SorenessRegion[]
  pain_flag: boolean
  pain_description: string
  motivation: number
  available_time_min: number
  steps_yesterday?: number
  nutrition_adherence?: number
  note: string
}

export interface TrendsState {
  status?: string
  entries?: number
  current_ema_kg?: number
  latest_raw_kg?: number
  week_change_kg?: number | null
  two_week_change_kg?: number | null
  stalled_14d?: boolean
  n_entries?: number
  last_entry_date?: string
  computed_at?: string
}
