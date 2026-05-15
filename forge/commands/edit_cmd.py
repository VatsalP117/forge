"""forge edit — Edit profile or coach rules in your default editor."""

from __future__ import annotations

import os
import subprocess

import typer
from rich.console import Console
from rich.panel import Panel

from forge.storage import (
    coach_notes_path,
    coach_rules_path,
    current_plan_path,
    goals_path,
    is_initialized,
    profile_path,
)

console = Console()

_FILE_MAP = {
    "profile": profile_path,
    "goals": goals_path,
    "plan": current_plan_path,
    "rules": coach_rules_path,
    "notes": coach_notes_path,
}


def edit(
    target: str = typer.Argument(
        ...,
        help="What to edit: profile | goals | plan | rules | notes",
    ),
) -> None:
    """Open a memory file in your default editor."""

    if not is_initialized():
        console.print("[red]Run [bold]forge init[/bold] first.[/red]")
        raise typer.Exit(1)

    if target not in _FILE_MAP:
        console.print(f"[red]Unknown target '{target}'. Choose from: {', '.join(_FILE_MAP)}[/red]")
        raise typer.Exit(1)

    path = _FILE_MAP[target]()
    if not path.exists():
        console.print(f"[yellow]{path} does not exist. Run forge init to create it.[/yellow]")
        raise typer.Exit(1)

    editor = os.environ.get("VISUAL") or os.environ.get("EDITOR") or "nano"
    console.print(f"[dim]Opening {path} in {editor}…[/dim]")
    try:
        subprocess.run([editor, str(path)], check=True)
        console.print(f"[green]✓ Saved {path.name}[/green]")
    except FileNotFoundError:
        console.print(f"[red]Editor '{editor}' not found. Set $EDITOR or $VISUAL.[/red]")
        raise typer.Exit(1)
    except subprocess.CalledProcessError:
        console.print("[yellow]Editor exited with an error.[/yellow]")
