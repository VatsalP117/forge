"""Main CLI entry point for Forge."""

import typer
from rich.console import Console

from forge.commands import (
    init,
    checkin,
    today,
    log_cmd,
    review,
    status,
    doctor,
    exercises,
    ask_cmd,
    edit_cmd,
    plan_cmd,
)

app = typer.Typer(
    name="forge",
    help="🏋️  Forge — your AI fitness trainer harness.",
    rich_markup_mode="rich",
    no_args_is_help=True,
)

console = Console()

app.add_typer(log_cmd.app, name="log", help="Log workout or nutrition data.")
app.add_typer(exercises.app, name="exercises", help="Browse and search the exercise library.")

app.command("init")(init.init)
app.command("checkin")(checkin.checkin)
app.command("today")(today.today)
app.command("review")(review.review)
app.command("status")(status.status)
app.command("doctor")(doctor.doctor)
app.command("ask")(ask_cmd.ask)
app.command("edit")(edit_cmd.edit)
app.command("plan")(plan_cmd.plan)


if __name__ == "__main__":
    app()
