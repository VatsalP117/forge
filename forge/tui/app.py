"""Full-screen Textual interface for Forge."""

from __future__ import annotations

from datetime import date

from textual import work
from textual.app import App, ComposeResult
from textual.containers import Horizontal, Vertical, VerticalScroll
from textual.widgets import Button, Checkbox, ContentSwitcher, Footer, Header, Input, Static, TextArea

from forge.storage import forge_dir, is_initialized
from forge.tui_bridge import (
    initialize_from_values,
    load_file_preview,
    run_ask_text,
    run_doctor_text,
    run_exercise_search_text,
    run_plan_text,
    run_review_text,
    run_status_text,
    generate_today_text,
    submit_checkin_from_note,
    submit_checkin_from_values,
    submit_nutrition_values,
    submit_workout_note,
)


class ForgeApp(App):
    """Forge full-screen terminal app."""

    CSS_PATH = "app.tcss"
    BINDINGS = [
        ("d", "show_view('dashboard')", "Dashboard"),
        ("s", "show_view('setup')", "Setup"),
        ("c", "show_view('checkin')", "Check-in"),
        ("t", "show_view('today')", "Today"),
        ("w", "show_view('workout')", "Workout"),
        ("n", "show_view('nutrition')", "Nutrition"),
        ("r", "show_view('review')", "Review"),
        ("a", "show_view('ask')", "Ask"),
        ("e", "show_view('exercises')", "Exercises"),
        ("o", "show_view('doctor')", "Doctor"),
        ("p", "show_view('plan')", "Plan"),
        ("f", "show_view('files')", "Files"),
        ("q", "quit", "Quit"),
    ]

    def compose(self) -> ComposeResult:
        yield Header(show_clock=True)
        with Horizontal(id="body"):
            with Vertical(id="sidebar"):
                yield Static("Forge", id="brand")
                yield Static(str(forge_dir()), id="forge-path")
                yield Button("Dashboard", id="nav-dashboard", classes="nav-button")
                yield Button("Setup", id="nav-setup", classes="nav-button")
                yield Button("Check-in", id="nav-checkin", classes="nav-button")
                yield Button("Today", id="nav-today", classes="nav-button")
                yield Button("Workout", id="nav-workout", classes="nav-button")
                yield Button("Nutrition", id="nav-nutrition", classes="nav-button")
                yield Button("Review", id="nav-review", classes="nav-button")
                yield Button("Ask", id="nav-ask", classes="nav-button")
                yield Button("Exercises", id="nav-exercises", classes="nav-button")
                yield Button("Doctor", id="nav-doctor", classes="nav-button")
                yield Button("Plan", id="nav-plan", classes="nav-button")
                yield Button("Files", id="nav-files", classes="nav-button")
            with ContentSwitcher(initial="dashboard", id="content"):
                yield self._dashboard_view()
                yield self._setup_view()
                yield self._checkin_view()
                yield self._today_view()
                yield self._workout_view()
                yield self._nutrition_view()
                yield self._review_view()
                yield self._ask_view()
                yield self._exercises_view()
                yield self._doctor_view()
                yield self._plan_view()
                yield self._files_view()
        yield Footer()

    def on_mount(self) -> None:
        self.title = "Forge"
        self.sub_title = "AI fitness trainer harness"
        self.action_show_view("dashboard")
        self._set_output(
            "dashboard-output",
            "\n".join(
                [
                    "Welcome to Forge.",
                    "",
                    "This is the full-screen coaching workspace.",
                    "Use the sidebar or keybindings to move through setup, check-ins, planning, logging, and reviews.",
                    "",
                    f"Initialized: {'yes' if is_initialized() else 'no'}",
                    f"Data directory: {forge_dir()}",
                ]
            ),
        )

    def action_show_view(self, view_id: str) -> None:
        self.query_one("#content", ContentSwitcher).current = view_id
        for button in self.query(".nav-button"):
            if button.id == f"nav-{view_id}":
                button.add_class("active")
            else:
                button.remove_class("active")

    def on_button_pressed(self, event: Button.Pressed) -> None:
        button_id = event.button.id or ""
        if button_id.startswith("nav-"):
            self.action_show_view(button_id.removeprefix("nav-"))
            return

        handlers = {
            "dashboard-refresh": self._handle_dashboard_refresh,
            "setup-submit": self._handle_setup_submit,
            "checkin-submit": self._handle_checkin_submit,
            "today-generate": self._handle_today_generate,
            "workout-submit": self._handle_workout_submit,
            "nutrition-submit": self._handle_nutrition_submit,
            "review-run": self._handle_review_run,
            "ask-submit": self._handle_ask_submit,
            "exercises-search": self._handle_exercises_search,
            "doctor-run": self._handle_doctor_run,
            "plan-run": self._handle_plan_run,
            "files-load": self._handle_files_load,
        }
        handler = handlers.get(button_id)
        if handler is not None:
            handler()

    def _input(self, widget_id: str) -> str:
        return self.query_one(f"#{widget_id}", Input).value.strip()

    def _checkbox(self, widget_id: str) -> bool:
        return self.query_one(f"#{widget_id}", Checkbox).value

    def _textarea(self, widget_id: str) -> str:
        return self.query_one(f"#{widget_id}", TextArea).text.strip()

    def _int(self, widget_id: str, default: int) -> int:
        try:
            return int(self._input(widget_id) or str(default))
        except ValueError:
            return default

    def _float(self, widget_id: str, default: float) -> float:
        try:
            return float(self._input(widget_id) or str(default))
        except ValueError:
            return default

    def _optional_int(self, widget_id: str) -> int | None:
        value = self._input(widget_id)
        if not value:
            return None
        try:
            return int(value)
        except ValueError:
            return None

    def _optional_float(self, widget_id: str) -> float | None:
        value = self._input(widget_id)
        if not value:
            return None
        try:
            return float(value)
        except ValueError:
            return None

    def _set_output(self, output_id: str, text: str) -> None:
        self.query_one(f"#{output_id}", Static).update(text)

    @work(thread=True, exclusive=True)
    def _run_job(self, output_id: str, fn, *args, **kwargs) -> None:
        try:
            text = fn(*args, **kwargs)
        except Exception as exc:  # pragma: no cover - defensive UI surface
            text = f"Error: {exc}"
        self.call_from_thread(self._set_output, output_id, text)

    def _handle_dashboard_refresh(self) -> None:
        self._set_output("dashboard-output", "Refreshing status…")
        self._run_job("dashboard-output", run_status_text)

    def _handle_setup_submit(self) -> None:
        self._set_output("setup-output", "Writing profile and plan…")
        self._run_job(
            "setup-output",
            initialize_from_values,
            name=self._input("setup-name") or "Vatsal",
            age=self._int("setup-age", 25),
            sex=self._input("setup-sex") or "male",
            height_cm=self._float("setup-height", 175.0),
            weight_kg=self._float("setup-weight", 75.0),
            timezone=self._input("setup-timezone") or "Asia/Kolkata",
            primary_goal=self._input("setup-goal") or "muscle_gain",
            time_horizon_weeks=self._int("setup-horizon", 16),
            training_level=self._input("setup-level") or "intermediate",
            days_per_week=self._int("setup-days", 4),
            session_length=self._int("setup-session-length", 60),
            min_session=self._int("setup-min-session", 30),
            equipment_raw=self._input("setup-equipment") or "barbell, dumbbells, machines, cables, cardio",
            injuries=self._input("setup-injuries") or "none",
            avoided_movements=self._input("setup-avoid") or "none",
            nutrition_mode=self._input("setup-nutrition") or "calories_macros",
            calorie_target=self._int("setup-calories", 0),
            protein_target=self._int("setup-protein", 0),
            coaching_style=self._input("setup-style") or "mixed",
            force=self._checkbox("setup-force"),
        )

    def _handle_checkin_submit(self) -> None:
        use_note = self._checkbox("checkin-use-note")
        note_blob = self._textarea("checkin-note-blob")
        self._set_output("checkin-output", "Submitting check-in…")
        if use_note and note_blob:
            self._run_job("checkin-output", submit_checkin_from_note, note_blob)
            return
        self._run_job(
            "checkin-output",
            submit_checkin_from_values,
            weight_kg=self._optional_float("checkin-weight"),
            sleep_hours=self._float("checkin-sleep-hours", 7.0),
            sleep_quality=self._int("checkin-sleep-quality", 7),
            energy=self._int("checkin-energy", 7),
            stress=self._int("checkin-stress", 3),
            motivation=self._int("checkin-motivation", 7),
            soreness_text=self._input("checkin-soreness"),
            pain_flag=self._checkbox("checkin-pain-flag"),
            pain_description=self._input("checkin-pain-description"),
            available_time_min=self._int("checkin-time", 60),
            steps_yesterday=self._optional_int("checkin-steps"),
            nutrition_adherence=self._optional_int("checkin-adherence"),
            note=self._textarea("checkin-note"),
        )

    def _handle_today_generate(self) -> None:
        self._set_output("today-output", "Generating today's plan…")
        self._run_job("today-output", generate_today_text, self._checkbox("today-assume-green"))

    def _handle_workout_submit(self) -> None:
        self._set_output("workout-output", "Saving workout log…")
        log_date = self._parse_date(self._input("workout-date"))
        note = self._textarea("workout-note")
        if not note:
            self._set_output("workout-output", "Paste a workout note first.")
            return
        self._run_job("workout-output", submit_workout_note, note, log_date)

    def _handle_nutrition_submit(self) -> None:
        self._set_output("nutrition-output", "Saving nutrition log…")
        self._run_job(
            "nutrition-output",
            submit_nutrition_values,
            log_date=self._parse_date(self._input("nutrition-date")),
            calories=self._optional_int("nutrition-calories"),
            protein_g=self._optional_float("nutrition-protein"),
            carbs_g=self._optional_float("nutrition-carbs"),
            fats_g=self._optional_float("nutrition-fats"),
            water_l=self._optional_float("nutrition-water"),
            meals=self._int("nutrition-meals", 0),
            adherence=self._optional_int("nutrition-adherence"),
            note=self._textarea("nutrition-note"),
        )

    def _handle_review_run(self) -> None:
        self._set_output("review-output", "Running weekly review…")
        self._run_job("review-output", run_review_text, self._checkbox("review-apply"))

    def _handle_ask_submit(self) -> None:
        question = self._textarea("ask-question")
        if not question:
            self._set_output("ask-output", "Enter a question for the coach.")
            return
        self._set_output("ask-output", "Asking coach…")
        self._run_job("ask-output", run_ask_text, question, self._checkbox("ask-full-context"))

    def _handle_exercises_search(self) -> None:
        self._set_output("exercises-output", "Searching exercise library…")
        self._run_job(
            "exercises-output",
            run_exercise_search_text,
            self._input("exercises-query"),
            self._input("exercises-category"),
            self._input("exercises-muscle"),
        )

    def _handle_doctor_run(self) -> None:
        self._set_output("doctor-output", "Running doctor checks…")
        self._run_job("doctor-output", run_doctor_text)

    def _handle_plan_run(self) -> None:
        self._set_output("plan-output", "Generating next week schedule…")
        self._run_job("plan-output", run_plan_text, self._checkbox("plan-apply"))

    def _handle_files_load(self) -> None:
        target = self._input("files-target") or "plan"
        self._set_output("files-output", load_file_preview(target))

    def _parse_date(self, value: str) -> date:
        if not value:
            return date.today()
        try:
            return date.fromisoformat(value)
        except ValueError:
            return date.today()

    def _dashboard_view(self) -> Vertical:
        return Vertical(
            Static("Dashboard", classes="view-title"),
            Static("Quick overview of your current state.", classes="view-subtitle"),
            Button("Refresh status", id="dashboard-refresh", classes="action-button"),
            VerticalScroll(Static(id="dashboard-output", classes="output")),
            id="dashboard",
            classes="view",
        )

    def _setup_view(self) -> Horizontal:
        return Horizontal(
            VerticalScroll(
                Static("Setup", classes="view-title"),
                Input(value="Vatsal", placeholder="Name", id="setup-name"),
                Input(value="25", placeholder="Age", id="setup-age"),
                Input(value="male", placeholder="Sex: male/female/other", id="setup-sex"),
                Input(value="175", placeholder="Height cm", id="setup-height"),
                Input(value="75", placeholder="Weight kg", id="setup-weight"),
                Input(value="Asia/Kolkata", placeholder="Timezone", id="setup-timezone"),
                Input(value="muscle_gain", placeholder="Goal", id="setup-goal"),
                Input(value="16", placeholder="Time horizon weeks", id="setup-horizon"),
                Input(value="intermediate", placeholder="Training level", id="setup-level"),
                Input(value="4", placeholder="Days/week", id="setup-days"),
                Input(value="60", placeholder="Session length min", id="setup-session-length"),
                Input(value="30", placeholder="Minimum session min", id="setup-min-session"),
                Input(
                    value="barbell, dumbbells, machines, cables, cardio",
                    placeholder="Equipment list",
                    id="setup-equipment",
                ),
                Input(value="none", placeholder="Injuries or pain", id="setup-injuries"),
                Input(value="none", placeholder="Movements to avoid", id="setup-avoid"),
                Input(value="calories_macros", placeholder="Nutrition mode", id="setup-nutrition"),
                Input(value="0", placeholder="Calories target", id="setup-calories"),
                Input(value="0", placeholder="Protein target", id="setup-protein"),
                Input(value="mixed", placeholder="Coaching style", id="setup-style"),
                Checkbox("Force overwrite existing setup", id="setup-force"),
                Button("Create / update profile", id="setup-submit", classes="action-button"),
                classes="form-pane",
            ),
            VerticalScroll(Static(id="setup-output", classes="output")),
            id="setup",
            classes="view split-view",
        )

    def _checkin_view(self) -> Horizontal:
        return Horizontal(
            VerticalScroll(
                Static("Check-in", classes="view-title"),
                Checkbox("Use pasted note instead of form fields", id="checkin-use-note"),
                TextArea("", id="checkin-note-blob"),
                Input(placeholder="Weight kg", id="checkin-weight"),
                Input(value="7.0", placeholder="Sleep hours", id="checkin-sleep-hours"),
                Input(value="7", placeholder="Sleep quality 1-10", id="checkin-sleep-quality"),
                Input(value="7", placeholder="Energy 1-10", id="checkin-energy"),
                Input(value="3", placeholder="Stress 1-10", id="checkin-stress"),
                Input(value="7", placeholder="Motivation 1-10", id="checkin-motivation"),
                Input(placeholder="Soreness e.g. quads:7, back:3", id="checkin-soreness"),
                Checkbox("Pain flag", id="checkin-pain-flag"),
                Input(placeholder="Pain description", id="checkin-pain-description"),
                Input(value="60", placeholder="Available time min", id="checkin-time"),
                Input(placeholder="Steps yesterday", id="checkin-steps"),
                Input(placeholder="Nutrition adherence 1-10", id="checkin-adherence"),
                TextArea("", id="checkin-note"),
                Button("Submit check-in", id="checkin-submit", classes="action-button"),
                classes="form-pane",
            ),
            VerticalScroll(Static(id="checkin-output", classes="output")),
            id="checkin",
            classes="view split-view",
        )

    def _today_view(self) -> Vertical:
        return Vertical(
            Static("Today", classes="view-title"),
            Checkbox("Assume green readiness if no check-in exists", id="today-assume-green"),
            Button("Generate today's plan", id="today-generate", classes="action-button"),
            VerticalScroll(Static(id="today-output", classes="output")),
            id="today",
            classes="view",
        )

    def _workout_view(self) -> Horizontal:
        return Horizontal(
            VerticalScroll(
                Static("Workout log", classes="view-title"),
                Static("Paste-friendly logging is the primary TUI flow. CLI subcommands still work for detailed entry."),
                Input(value=date.today().isoformat(), placeholder="YYYY-MM-DD", id="workout-date"),
                TextArea("", id="workout-note"),
                Button("Save workout note", id="workout-submit", classes="action-button"),
                classes="form-pane",
            ),
            VerticalScroll(Static(id="workout-output", classes="output")),
            id="workout",
            classes="view split-view",
        )

    def _nutrition_view(self) -> Horizontal:
        return Horizontal(
            VerticalScroll(
                Static("Nutrition log", classes="view-title"),
                Input(value=date.today().isoformat(), placeholder="YYYY-MM-DD", id="nutrition-date"),
                Input(placeholder="Calories", id="nutrition-calories"),
                Input(placeholder="Protein g", id="nutrition-protein"),
                Input(placeholder="Carbs g", id="nutrition-carbs"),
                Input(placeholder="Fats g", id="nutrition-fats"),
                Input(placeholder="Water L", id="nutrition-water"),
                Input(value="0", placeholder="Meals", id="nutrition-meals"),
                Input(placeholder="Adherence 1-10", id="nutrition-adherence"),
                TextArea("", id="nutrition-note"),
                Button("Save nutrition log", id="nutrition-submit", classes="action-button"),
                classes="form-pane",
            ),
            VerticalScroll(Static(id="nutrition-output", classes="output")),
            id="nutrition",
            classes="view split-view",
        )

    def _review_view(self) -> Vertical:
        return Vertical(
            Static("Weekly review", classes="view-title"),
            Checkbox("Apply plan updates after review", value=True, id="review-apply"),
            Button("Run weekly review", id="review-run", classes="action-button"),
            VerticalScroll(Static(id="review-output", classes="output")),
            id="review",
            classes="view",
        )

    def _ask_view(self) -> Horizontal:
        return Horizontal(
            VerticalScroll(
                Static("Ask coach", classes="view-title"),
                Checkbox("Use full context", id="ask-full-context"),
                TextArea("", id="ask-question"),
                Button("Ask", id="ask-submit", classes="action-button"),
                classes="form-pane",
            ),
            VerticalScroll(Static(id="ask-output", classes="output")),
            id="ask",
            classes="view split-view",
        )

    def _exercises_view(self) -> Horizontal:
        return Horizontal(
            VerticalScroll(
                Static("Exercise library", classes="view-title"),
                Input(placeholder="Query", id="exercises-query"),
                Input(placeholder="Category", id="exercises-category"),
                Input(placeholder="Muscle", id="exercises-muscle"),
                Button("Search exercises", id="exercises-search", classes="action-button"),
                classes="form-pane",
            ),
            VerticalScroll(Static(id="exercises-output", classes="output")),
            id="exercises",
            classes="view split-view",
        )

    def _doctor_view(self) -> Vertical:
        return Vertical(
            Static("Doctor", classes="view-title"),
            Button("Run doctor", id="doctor-run", classes="action-button"),
            VerticalScroll(Static(id="doctor-output", classes="output")),
            id="doctor",
            classes="view",
        )

    def _plan_view(self) -> Vertical:
        return Vertical(
            Static("Next week plan", classes="view-title"),
            Checkbox("Append generated schedule to current plan", id="plan-apply"),
            Button("Generate next week", id="plan-run", classes="action-button"),
            VerticalScroll(Static(id="plan-output", classes="output")),
            id="plan",
            classes="view",
        )

    def _files_view(self) -> Horizontal:
        return Horizontal(
            VerticalScroll(
                Static("Files", classes="view-title"),
                Input(value="plan", placeholder="profile | goals | plan | rules | notes", id="files-target"),
                Button("Load file preview", id="files-load", classes="action-button"),
                classes="form-pane",
            ),
            VerticalScroll(Static(id="files-output", classes="output")),
            id="files",
            classes="view split-view",
        )


def run_tui() -> None:
    ForgeApp().run()
