"""forge today — Get today's adapted workout plan."""

from __future__ import annotations

import typer
from rich.console import Console
from rich.panel import Panel

from forge.ai import chat, load_prompt
from forge.storage import (
    build_context,
    is_initialized,
    read_json,
    readiness_path,
    today_state_path,
)

console = Console()


def today(
    verbose: bool = typer.Option(False, "--verbose", "-v", help="Include full context summary."),
) -> None:
    """Get today's adapted workout based on your readiness and plan."""

    if not is_initialized():
        console.print("[red]Run [bold]forge init[/bold] first.[/red]")
        raise typer.Exit(1)

    readiness = read_json(readiness_path())
    state = read_json(today_state_path())

    if not readiness:
        console.print(
            "[yellow]No check-in found for today. Run [bold]forge checkin[/bold] first for a personalised plan.[/yellow]"
        )
        if not typer.confirm("Generate a plan with default readiness?", default=False):
            raise typer.Exit()

    console.print("[dim]Building today's plan…[/dim]")

    context = build_context(
        include_profile=True,
        include_goals=True,
        include_plan=True,
        include_rules=True,
        include_notes=True,
        include_today=True,
        include_readiness=True,
        last_n_checkins=5,
        last_n_workouts=5,
    )

    if verbose:
        console.print(Panel(context[:2000] + "…" if len(context) > 2000 else context, title="Context", border_style="dim"))

    system = load_prompt("system") + "\n\n" + load_prompt("today")
    user = f"""Generate today's adapted workout.

Context:
{context}

{"Today's readiness: " + str(readiness) if readiness else "No check-in today — assume green readiness."}
{"Today's state: " + str(state) if state else ""}

Generate the plan now."""

    try:
        plan = chat(system=system, user=user, max_tokens=1024)
        console.print(Panel(plan, title="[bold]Today's Plan[/bold]", border_style="green"))
    except Exception as e:
        console.print(f"[red]Failed to generate plan: {e}[/red]")
        raise typer.Exit(1)

    console.print("\n[dim]After your session, run:[/dim] [bold]forge log workout[/bold]")
