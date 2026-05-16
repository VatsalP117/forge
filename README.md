# Forge - AI Fitness Trainer Harness

> Every day I tell it what is true. It updates what I should do next.

Forge is now a local-first coaching OS built around the **opencode-style stack**:

- **Bun** runtime
- **TypeScript**
- **OpenTUI**
- **SolidJS**

The older Python/Textual implementation is still in the repo as a temporary compatibility layer, but the **primary runtime is the Bun/OpenTUI app**.

## Setup

```bash
cd path/to/forge

bun install

# optional: expose the bin globally
bun link

# configure your model credentials
cp .env.example .env
# edit .env and set OPENAI_API_KEY
```

Run the app:

```bash
forge
```

Or without linking:

```bash
bun run src/index.ts
```

## Full-screen TUI

Running `forge` with no arguments opens the full-screen OpenTUI interface.

- **Main transcript:** one scrolling session feed, like a chat shell
- **Bottom composer:** type freeform questions or slash commands
- **Right rail:** wider session info rail with current status snapshot and command/file preview
- **No command sidebar:** workflows now run through `/command` routing instead of screen switching
- **Empty state:** new sessions open on a centered landing shell instead of a pre-filled transcript

Core keys:

- `enter` run current workflow
- `ctrl+l` clear the composer
- `ctrl+k` clear the transcript
- `ctrl+p` start a slash command
- `ctrl+q` quit

Common slash commands:

```text
/help
/status
/today
/checkin
/workout
/nutrition
/review
/plan
/doctor
/exercises
/file plan
/init
/context full
```

Plain text without a slash is treated as an AI coach question. For `/init` and `/nutrition`, inline key/value input works best with `;` separators.

## CLI Surface

The scripting surface is still preserved:

```bash
forge init
forge checkin
forge today
forge log workout --paste "bench 3x8 @ 80, row 3x10 @ 60"
forge log nutrition
forge review week
forge plan next-week
forge status
forge doctor
forge ask "Why is my bench stalling?"
forge exercises search squat
forge edit plan
```

## Local-first Data Model

All data lives in `~/.forge` by default:

```text
memory/         profile.md, goals.md, current-plan.md, coach-rules.md, coach-notes.md
state/          today.json, readiness.json, trends.json
logs/daily/     YYYY-MM-DD.md
logs/workouts/  YYYY-MM-DD.md
logs/nutrition/ YYYY-MM-DD.md
data/           settings.json, workouts.jsonl, bodyweight.jsonl, exercise-history.json
reviews/        YYYY-WW.md
prompts/        prompt overrides
```

The Bun rewrite intentionally keeps the same human-readable storage model so existing data and workflows stay compatible.

## Development

Primary Bun workflow:

```bash
bun run typecheck
bun test
bun run build
```

Legacy Python regression suite:

```bash
python3 -m pip install .
python3 -m pytest -q
```

## Architecture

Primary Bun runtime:

```text
bin/forge            Bun entrypoint
src/index.ts         yargs CLI + default TUI launch
src/tui/app.tsx      OpenTUI + Solid full-screen interface
src/lib/storage.ts   local file model and context building
src/lib/readiness.ts readiness scoring engine
src/lib/progression.ts
src/lib/trends.ts
src/lib/ai.ts        OpenAI-compatible client and prompt loading
src/lib/workflows.ts shared app workflows used by CLI and TUI
tests/runtime.test.ts
```

Legacy Python sources remain under `forge/` for transition safety.

## Configuration

Environment variables:

- `OPENAI_API_KEY` - required
- `OPENAI_BASE_URL` - optional, defaults to `https://api.openai.com/v1`
- `OPENAI_MODEL` - optional, defaults to `gpt-4o`
- `FORGE_DIR` - optional, defaults to `~/.forge`

DeepSeek-compatible example:

```env
OPENAI_API_KEY=your_deepseek_key
OPENAI_BASE_URL=https://api.deepseek.com
OPENAI_MODEL=deepseek-v4-flash
```
