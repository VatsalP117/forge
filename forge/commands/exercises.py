"""forge exercises — Search and browse the exercise library."""

from __future__ import annotations

import json

import typer
from rich.console import Console
from rich.table import Table

from forge.storage import forge_dir
from forge.tui_bridge import _ensure_exercises_seeded

console = Console()
app = typer.Typer(no_args_is_help=True)


def _load_exercises() -> list[dict]:
    _ensure_exercises_seeded()
    p = forge_dir() / "data" / "exercises.json"
    if not p.exists():
        return []
    return json.loads(p.read_text())


@app.command("search")
def search(
    query: str = typer.Argument("", help="Search term (name, muscle, category, equipment)."),
    category: str = typer.Option("", "--category", "-c", help="Filter by category (legs, push, pull, core, cardio)."),
    muscle: str = typer.Option("", "--muscle", "-m", help="Filter by muscle group."),
) -> None:
    """Search the exercise library."""
    exercises = _load_exercises()

    if not exercises:
        console.print("[yellow]No exercises database found at data/exercises.json[/yellow]")
        raise typer.Exit()

    results = exercises

    if category:
        results = [e for e in results if e.get("category", "").lower() == category.lower()]

    if muscle:
        m = muscle.lower()
        results = [
            e for e in results
            if any(m in pm.lower() for pm in e.get("primary_muscles", []))
            or any(m in sm.lower() for sm in e.get("secondary_muscles", []))
        ]

    if query:
        q = query.lower()
        results = [
            e for e in results
            if q in e.get("name", "").lower()
            or q in e.get("category", "").lower()
            or any(q in pm.lower() for pm in e.get("primary_muscles", []))
            or any(q in eq.lower() for eq in e.get("equipment", []))
        ]

    if not results:
        console.print("[yellow]No exercises found matching your search.[/yellow]")
        return

    table = Table(show_header=True, header_style="bold cyan")
    table.add_column("Name", style="bold")
    table.add_column("Category")
    table.add_column("Primary Muscles")
    table.add_column("Equipment")
    table.add_column("Substitutions")

    for e in results:
        table.add_row(
            e["name"],
            e.get("category", ""),
            ", ".join(e.get("primary_muscles", [])),
            ", ".join(e.get("equipment", [])) or "bodyweight",
            ", ".join(e.get("substitutions", [])[:3]),
        )

    console.print(table)
    console.print(f"\n[dim]{len(results)} result(s)[/dim]")
