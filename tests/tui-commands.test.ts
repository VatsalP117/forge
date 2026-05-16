import { describe, expect, test } from "bun:test"

import { normalizeFileTarget, parseInitDraft, parseNutritionDraft, parsePromptInput } from "../src/tui/commands.ts"

describe("TUI slash command parsing", () => {
  test("plain text becomes an ask prompt", () => {
    const parsed = parsePromptInput("How should I deload next week?")
    expect(parsed).toEqual({
      kind: "ask",
      question: "How should I deload next week?",
      raw: "How should I deload next week?",
    })
  })

  test("multiline slash commands preserve the body", () => {
    const parsed = parsePromptInput("/checkin slept 7h\nenergy 8/10\nstress 3/10")
    expect(parsed).toEqual({
      kind: "slash",
      command: "checkin",
      body: "slept 7h\nenergy 8/10\nstress 3/10",
      raw: "/checkin slept 7h\nenergy 8/10\nstress 3/10",
    })
  })

  test("file targets normalize to a supported preview target", () => {
    expect(normalizeFileTarget("PLAN")).toBe("plan")
    expect(normalizeFileTarget("something-else")).toBe("profile")
  })

  test("init and nutrition drafts parse into workflow payloads", () => {
    const init = parseInitDraft("name: Vatsal\nprimary_goal: strength\ntraining_level: advanced\nforce: true")
    expect(init.values.name).toBe("Vatsal")
    expect(init.values.primary_goal).toBe("strength")
    expect(init.values.training_level).toBe("advanced")
    expect(init.force).toBe(true)

    const nutrition = parseNutritionDraft("date: today\ncalories: 2200\nprotein_g: 170\nmeals: 4\nnote: locked in")
    expect(nutrition.calories).toBe(2200)
    expect(nutrition.protein_g).toBe(170)
    expect(nutrition.meals).toBe(4)
    expect(nutrition.note).toBe("locked in")
  })
})
