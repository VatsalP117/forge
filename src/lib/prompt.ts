import { createInterface } from "node:readline/promises"
import { stdin as input, stdout as output } from "node:process"

export class PromptSession {
  private rl = createInterface({ input, output })

  async ask(label: string, defaultValue = ""): Promise<string> {
    const suffix = defaultValue ? ` [${defaultValue}]` : ""
    const answer = await this.rl.question(`${label}${suffix}: `)
    return answer.trim() || defaultValue
  }

  async askInt(label: string, defaultValue: number, min = 0, max = 9999): Promise<number> {
    while (true) {
      const answer = await this.ask(label, String(defaultValue))
      const value = Number.parseInt(answer, 10)
      if (!Number.isNaN(value) && value >= min && value <= max) return value
      output.write(`Please enter a number between ${min} and ${max}.\n`)
    }
  }

  async askFloat(label: string, defaultValue: number): Promise<number> {
    while (true) {
      const answer = await this.ask(label, String(defaultValue))
      const value = Number.parseFloat(answer)
      if (!Number.isNaN(value)) return value
      output.write("Please enter a valid number.\n")
    }
  }

  async askOptionalInt(label: string): Promise<number | undefined> {
    const answer = await this.ask(label)
    if (!answer) return undefined
    const value = Number.parseInt(answer, 10)
    return Number.isNaN(value) ? undefined : value
  }

  async askOptionalFloat(label: string): Promise<number | undefined> {
    const answer = await this.ask(label)
    if (!answer) return undefined
    const value = Number.parseFloat(answer)
    return Number.isNaN(value) ? undefined : value
  }

  async confirm(label: string, defaultValue = true): Promise<boolean> {
    const suffix = defaultValue ? " [Y/n]" : " [y/N]"
    const answer = (await this.rl.question(`${label}${suffix}: `)).trim().toLowerCase()
    if (!answer) return defaultValue
    return ["y", "yes"].includes(answer)
  }

  close(): void {
    this.rl.close()
  }
}
