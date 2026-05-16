"""Tests for CLI launch behavior after TUI migration."""

from __future__ import annotations

from typer.testing import CliRunner

from forge import cli


runner = CliRunner()


def test_no_args_launches_tui(monkeypatch):
    calls: list[str] = []

    monkeypatch.setattr(cli, "launch_tui", lambda: calls.append("tui"))

    result = runner.invoke(cli.app, [])

    assert result.exit_code == 0
    assert calls == ["tui"]


def test_tui_command_launches_tui(monkeypatch):
    calls: list[str] = []

    monkeypatch.setattr(cli, "launch_tui", lambda: calls.append("tui"))

    result = runner.invoke(cli.app, ["tui"])

    assert result.exit_code == 0
    assert calls == ["tui"]


def test_help_still_lists_subcommands():
    result = runner.invoke(cli.app, ["--help"])

    assert result.exit_code == 0
    assert "tui" in result.stdout
    assert "checkin" in result.stdout
    assert "doctor" in result.stdout
