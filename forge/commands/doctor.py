"""forge doctor — Validate data and setup."""

from __future__ import annotations

import json
from pathlib import Path

import typer
from rich.console import Console
from rich.panel import Panel
from rich.table import Table

from forge.storage import (
    coach_rules_path,
    current_plan_path,
    forge_dir,
    goals_path,
    profile_path,
    settings_path,
    read_json,
)

console = Console()


def doctor() -> None:
    """Validate your Forge setup and data integrity."""

    issues: list[tuple[str, str]] = []  # (severity, message)
    checks: list[tuple[str, bool, str]] = []  # (check, passed, note)

    def check(name: str, condition: bool, fix: str = "") -> None:
        checks.append((name, condition, fix))
        if not condition:
            issues.append(("warn", f"{name}: {fix}"))

    # --- Settings ---
    settings_ok = settings_path().exists()
    check("settings.json exists", settings_ok, "Run forge init")
    if settings_ok:
        data = read_json(settings_path(), {})
        check("Forge initialized", data.get("initialized", False), "Run forge init")
        check("OpenAI API key set", bool(__import__("os").environ.get("OPENAI_API_KEY")), "Set OPENAI_API_KEY in .env")

    # --- Memory files ---
    check("memory/profile.md exists", profile_path().exists(), "Run forge init")
    check("memory/goals.md exists", goals_path().exists(), "Run forge init")
    check("memory/current-plan.md exists", current_plan_path().exists(), "Run forge init")
    check("memory/coach-rules.md exists", coach_rules_path().exists(), "Run forge init")

    # --- Data files ---
    data_dir = forge_dir() / "data"
    check("data/ directory exists", data_dir.exists(), "Run forge init")

    # --- JSON validity ---
    json_files = list((forge_dir() / "data").glob("*.json")) + list((forge_dir() / "state").glob("*.json"))
    for f in json_files:
        try:
            json.loads(f.read_text())
            check(f"{f.name} valid JSON", True)
        except json.JSONDecodeError as e:
            check(f"{f.name} valid JSON", False, str(e))

    # --- JSONL validity ---
    jsonl_files = list((forge_dir() / "data").glob("*.jsonl"))
    for f in jsonl_files:
        bad_lines = 0
        for i, line in enumerate(f.read_text().splitlines(), 1):
            line = line.strip()
            if not line:
                continue
            try:
                json.loads(line)
            except json.JSONDecodeError:
                bad_lines += 1
        check(f"{f.name} valid JSONL", bad_lines == 0, f"{bad_lines} invalid line(s)")

    # --- Directories ---
    for d in ["logs/daily", "logs/workouts", "logs/nutrition", "reviews", "state"]:
        p = forge_dir() / d
        check(f"{d}/ directory exists", p.exists(), f"mkdir -p {d}")

    # --- Display ---
    table = Table(show_header=True)
    table.add_column("Check", style="dim")
    table.add_column("Status", width=8)
    table.add_column("Note")

    for name, passed, note in checks:
        status = "[green]✓[/green]" if passed else "[red]✗[/red]"
        table.add_row(name, status, note if not passed else "")

    console.print(Panel(table, title="[bold]Forge Doctor[/bold]", border_style="blue"))

    if not issues:
        console.print("[green]✅  All checks passed.[/green]")
    else:
        console.print(f"\n[red]{len(issues)} issue(s) found.[/red]")
        for sev, msg in issues:
            console.print(f"  [red]✗[/red] {msg}")
        raise typer.Exit(1)
