# Forge — AI Fitness Trainer Harness

A local-first CLI coaching OS. Every day you tell it what is true. It updates what you should do next.

## Setup

```bash
pip install -e .
cp .env.example .env
# Add your OPENAI_API_KEY to .env
forge init
```

## Daily use

```bash
forge checkin          # 30-90 second daily check-in
forge today            # Get today's adapted workout
forge log workout      # Log what you did
forge log nutrition    # Log nutrition (optional)
forge status           # Quick snapshot
```

## Weekly

```bash
forge review week      # Full weekly review + plan update
```

## Utilities

```bash
forge doctor           # Validate data and setup
forge --help           # All commands
```

## Data

All data lives locally in `memory/`, `logs/`, `data/`, `state/`, `reviews/`.
Human-readable markdown + JSON. Diff, backup, or edit at will.
