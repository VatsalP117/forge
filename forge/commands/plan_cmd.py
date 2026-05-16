"""forge plan — Plan next week or view upcoming schedule."""

from __future__ import annotations

import typer
from rich.console import Console
from rich.panel import Panel

from forge.ai import chat, load_prompt
from forge.storage import (
    build_context,
    current_plan_path,
    is_initialized,
    read_md,
    write_md,
)

console = Console()


def plan(
    period: str = typer.Argument("next-week", help="Period: 'next-week'"),
    apply: bool = typer.Option(False, "--apply", help="Apply the generated schedule to current-plan.md"),
) -> None:
    """Preview or generate next week's training schedule."""

    if period != "next-week":
        console.print(f"[red]Unknown period '{period}'. Only 'next-week' is supported.[/red]")
        raise typer.Exit(1)

    if not is_initialized():
        console.print("[red]Run [bold]forge init[/bold] first.[/red]")
        raise typer.Exit(1)

    context = build_context(
        include_profile=True,
        include_goals=True,
        include_plan=True,
        include_rules=True,
        include_notes=True,
        include_today=False,
        include_readiness=False,
        last_n_checkins=7,
        last_n_workouts=7,
    )

    system = load_prompt("system")
    user = f"""Generate a concrete training schedule for NEXT WEEK based on the context below.

Output format:
## Next Week Schedule

| Day       | Session        | Notes |
|-----------|----------------|-------|
| Monday    | ...            | ...   |
| Tuesday   | ...            | ...   |
...

Then list:
- Any changes from the current week's plan and why.
- Key performance targets for the week (which exercises to push, which to maintain).
- One behavioural focus for the week.

Context:
{context}

Be specific. Reference the current plan's day templates."""

    console.print("[dim]Generating next week's plan…[/dim]")

    try:
        schedule = chat(system=system, user=user, max_tokens=1024, temperature=0.3, thinking=True)
        console.print(Panel(schedule, title="Next Week Schedule", border_style="blue"))
    except Exception as e:
        console.print(f"[red]Failed: {e}[/red]")
        raise typer.Exit(1)

    if apply or typer.confirm("Add this schedule to current-plan.md?", default=False):
        current = read_md(current_plan_path())
        updated = current + f"\n\n---\n\n## AI-Generated Next Week Schedule\n\n{schedule}\n"
        write_md(current_plan_path(), updated)
        console.print("[green]✓ Appended to current-plan.md[/green]")
