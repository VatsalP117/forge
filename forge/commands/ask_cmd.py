"""forge ask — Ask the AI coach a free-form question."""

from __future__ import annotations

import typer
from rich.console import Console
from rich.panel import Panel

from forge.ai import chat, load_prompt
from forge.storage import build_context, is_initialized

console = Console()


def ask(
    question: str = typer.Argument(..., help='Question for the AI coach e.g. "Why is my bench stalling?"'),
    full_context: bool = typer.Option(False, "--full-context", "-f", help="Include full memory context."),
) -> None:
    """Ask the AI coach a free-form question."""

    if not is_initialized():
        console.print("[red]Run [bold]forge init[/bold] first.[/red]")
        raise typer.Exit(1)

    context = build_context(
        include_profile=True,
        include_goals=True,
        include_plan=full_context,
        include_rules=full_context,
        include_notes=True,
        include_today=True,
        include_readiness=True,
        last_n_checkins=3 if not full_context else 7,
        last_n_workouts=3 if not full_context else 7,
    )

    system = load_prompt("system")
    user = f"""Context:
{context}

Question: {question}"""

    console.print(f"[dim]Asking: {question}[/dim]\n")

    try:
        answer = chat(system=system, user=user)
        console.print(Panel(answer, title="Coach", border_style="cyan"))
    except Exception as e:
        console.print(f"[red]Failed: {e}[/red]")
        raise typer.Exit(1)
