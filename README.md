# Forge — AI Fitness Trainer Harness

> Every day I tell it what is true. It updates what I should do next.

A local-first coaching OS built with Python + Typer + Textual + Pydantic + Rich.

## Setup

```bash
# Clone / navigate to the forge directory
cd path/to/forge

# Create and activate a virtual env
python3 -m venv .venv
source .venv/bin/activate

# Install globally as a CLI
python3 -m pip install --user .

# Configure your OpenAI API key
cp .env.example .env
# Edit .env and set OPENAI_API_KEY

# Launch the full-screen TUI
forge
```

## Full-screen TUI

`forge` now opens a full-screen Textual interface by default.

- **Sidebar navigation:** Dashboard, Setup, Check-in, Today, Workout, Nutrition, Review, Ask, Exercises, Doctor, Plan, Files
- **Keyboard shortcuts:** `d s c t w n r a e o p f q`
- **Default storage:** `~/.forge`
- **Same command surface preserved:** every legacy subcommand still works

If you prefer explicit launch:

```bash
forge tui
```

If you want one-off scripted flows, all command-style entry points still exist:

```bash
forge init
forge checkin
forge today
forge log workout --paste "bench 3x8 @ 80, row 3x10 @ 60"
forge review week
```

## Daily Workflow (< 2 minutes)

```bash
forge checkin          # 30–90 second daily check-in → readiness score
forge today            # Get today's adapted workout (green/yellow/red)
forge log workout      # Log what you did (interactive or --paste free text)
forge status           # Quick snapshot: readiness, weight trend, weekly completion
```

## Weekly

```bash
forge review week      # Full weekly review + plan update
forge plan next-week   # Preview next week's schedule
```

## Utilities

```bash
forge log nutrition    # Log nutrition macros
forge ask "Why is my bench stalling?"  # Ask the AI coach anything
forge exercises search [query]         # Browse the exercise library
forge exercises search --muscle quads  # Filter by muscle group
forge edit profile     # Edit your profile in $EDITOR
forge edit plan        # Edit current training plan
forge doctor           # Validate data and setup integrity
forge --help           # All commands
```

## Commands Reference

| Command | Description |
|---------|-------------|
| `forge init` | First-time setup wizard |
| `forge checkin` | Daily check-in + readiness scoring |
| `forge today` | AI-adapted workout for today |
| `forge log workout` | Log a workout session |
| `forge log nutrition` | Log nutrition macros |
| `forge review week` | Weekly review + plan update |
| `forge plan next-week` | Generate next week's schedule |
| `forge status` | Concise state snapshot |
| `forge doctor` | Validate setup and data |
| `forge ask "..."` | Free-form AI coach question |
| `forge edit <target>` | Edit profile/goals/plan/rules/notes |
| `forge exercises search` | Browse exercise library |
| `forge tui` | Explicitly launch the full-screen TUI |

## Data

All data lives locally in `~/.forge` by default — human-readable, diffable, backuppable:

```
memory/         profile.md, goals.md, current-plan.md, coach-rules.md
state/          today.json, readiness.json, trends.json
logs/daily/     YYYY-MM-DD.md  (daily check-ins)
logs/workouts/  YYYY-MM-DD.md  (workout logs)
logs/nutrition/ YYYY-MM-DD.md  (nutrition logs)
data/           workouts.jsonl, bodyweight.jsonl, exercise-history.json
reviews/        YYYY-WW.md     (weekly reviews)
prompts/        system.md, daily-checkin.md, today.md, weekly-review.md
```

## Running Tests

```bash
pip install pytest
pytest tests/
```

## Architecture

```
forge/
  cli.py          — Typer app, command routing
  models.py       — Pydantic data models
  storage.py      — File I/O, path helpers, context builder
  readiness.py    — Rule-based readiness scoring engine
  progression.py  — Double-progression tracking
  trends.py       — Body weight EMA + stall detection
  ai.py           — OpenAI-compatible client + prompt loader
  tui_bridge.py   — TUI bridge into existing CLI workflows
  tui/            — Full-screen Textual application
  prompts/        — Built-in prompt files (overridable in project root)
  commands/       — One module per command
```

## Configuration

`.env` variables:
- `OPENAI_API_KEY` — required
- `OPENAI_BASE_URL` — optional (default: `https://api.openai.com/v1`)
- `OPENAI_MODEL` — optional (default: `gpt-4o`)
- `FORGE_DIR` — optional (default: `~/.forge`)

For DeepSeek V4 Flash:

```env
OPENAI_API_KEY=your_deepseek_key
OPENAI_BASE_URL=https://api.deepseek.com
OPENAI_MODEL=deepseek-v4-flash
```

Forge disables DeepSeek thinking mode for everyday AI calls and enables it for heavier weekly review and next-week planning calls.
