"""forge review — Weekly and other review commands."""

from __future__ import annotations

from datetime import date, timedelta

import typer
from rich.console import Console
from rich.panel import Panel

from forge.ai import chat, load_prompt
from forge.storage import (
    build_context,
    forge_dir,
    is_initialized,
    weekly_review_path,
    write_md,
    current_plan_path,
    read_md,
)

console = Console()


def review(
    period: str = typer.Argument("week", help="Review period: 'week'"),
) -> None:
    """Run a weekly review: analyse the past 7 days and update the plan."""

    if period != "week":
        console.print(f"[red]Unknown review period: {period}. Only 'week' is supported.[/red]")
        raise typer.Exit(1)

    if not is_initialized():
        console.print("[red]Run [bold]forge init[/bold] first.[/red]")
        raise typer.Exit(1)

    today = date.today()
    iso_week = today.strftime("%Y-W%V")

    console.print(Panel(f"Weekly Review — [bold]{iso_week}[/bold]", border_style="blue"))
    console.print("[dim]Collecting data from the past 7 days…[/dim]")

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

    # Also include nutrition logs
    nutrition_content = _collect_nutrition_logs(7)

    system = load_prompt("system") + "\n\n" + load_prompt("weekly-review")
    nutrition_section = ("Nutrition logs:\n" + nutrition_content) if nutrition_content else "No nutrition logs this week."
    user = f"""Run the weekly review for {iso_week}.

Context:
{context}

{nutrition_section}

Today is {today.isoformat()}.

Produce the full weekly review following the format in your instructions."""

    console.print("[dim]Generating review…[/dim]")

    try:
        review_text = chat(system=system, user=user, max_tokens=2048, temperature=0.3, thinking=True)
    except Exception as e:
        console.print(f"[red]Failed to generate review: {e}[/red]")
        raise typer.Exit(1)

    # Save review
    review_md = f"# Weekly Review — {iso_week}\n\n*Generated: {today.isoformat()}*\n\n{review_text}"
    write_md(weekly_review_path(iso_week), review_md)

    console.print(Panel(review_text, title=f"Weekly Review — {iso_week}", border_style="blue"))

    # Ask if the AI should update the plan
    console.print("\n[dim]Would you like to apply plan updates from this review?[/dim]")
    if typer.confirm("Apply plan updates now?", default=True):
        _update_plan_from_review(review_text, today)

    console.print(f"\n[dim]Review saved to {weekly_review_path(iso_week)}[/dim]")


def _collect_nutrition_logs(days: int) -> str:
    today = date.today()
    parts = []
    fd = forge_dir()
    for i in range(days):
        d = today - timedelta(days=i)
        p = fd / "logs" / "nutrition" / f"{d.isoformat()}.md"
        if p.exists():
            parts.append(p.read_text())
    return "\n\n---\n\n".join(reversed(parts))


def _update_plan_from_review(review_text: str, today: date) -> None:
    """Ask the AI to produce a patch for the current plan based on the review."""
    current_plan = read_md(current_plan_path())

    system = load_prompt("system")
    user = f"""Based on this weekly review, produce an updated version of the current training plan.
Make only the changes described in the review's "Plan Changes" and "Next Week Schedule" sections.
Keep everything else the same.
Output ONLY the full updated plan markdown, no explanation.

Weekly review:
{review_text}

Current plan:
{current_plan}"""

    try:
        updated_plan = chat(system=system, user=user, max_tokens=2048, temperature=0.3, thinking=True)
        # Prepend a change log entry
        change_log = f"\n\n---\n\n*Updated after weekly review {today.strftime('%Y-W%V')} on {today.isoformat()}*\n\n"
        write_md(current_plan_path(), updated_plan + change_log)
        console.print("[green]✅  Plan updated.[/green]")
    except Exception as e:
        console.print(f"[yellow]Could not update plan: {e}[/yellow]")
