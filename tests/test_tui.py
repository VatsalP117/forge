"""Smoke tests for the full-screen Textual app."""

from __future__ import annotations

import pytest

from forge.tui import ForgeApp


@pytest.mark.anyio
async def test_tui_mounts():
    app = ForgeApp()

    async with app.run_test() as pilot:
        assert app.query_one("#sidebar")
        assert app.query_one("#content").current == "dashboard"


@pytest.mark.anyio
async def test_navigation_switches_views():
    app = ForgeApp()

    async with app.run_test() as pilot:
        await pilot.click("#nav-checkin")
        assert app.query_one("#content").current == "checkin"

        app.action_show_view("files")
        assert app.query_one("#content").current == "files"
