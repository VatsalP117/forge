"""Tests for storage helpers."""

from __future__ import annotations

import json
import tempfile
from datetime import date
from pathlib import Path

import pytest

from forge.models import BodyWeightEntry, CheckIn
from forge.storage import append_jsonl, default_forge_dir, forge_dir, read_jsonl, read_json, write_json, read_md, write_md


class TestJsonHelpers:
    def test_write_and_read_json(self, tmp_path):
        p = tmp_path / "test.json"
        write_json(p, {"a": 1, "b": [1, 2, 3]})
        data = read_json(p)
        assert data["a"] == 1
        assert data["b"] == [1, 2, 3]

    def test_read_missing_returns_default(self, tmp_path):
        p = tmp_path / "nope.json"
        assert read_json(p) is None
        assert read_json(p, default={}) == {}


class TestForgeDir:
    def test_defaults_to_home_forge_dir(self, monkeypatch):
        monkeypatch.delenv("FORGE_DIR", raising=False)
        assert forge_dir() == default_forge_dir()

    def test_env_override_expands_user(self, monkeypatch):
        monkeypatch.setenv("FORGE_DIR", "~/custom-forge")
        assert forge_dir() == Path.home() / "custom-forge"


class TestJsonlHelpers:
    def test_append_and_read_jsonl(self, tmp_path):
        p = tmp_path / "data.jsonl"
        e1 = BodyWeightEntry(date=date(2026, 1, 1), weight_kg=75.0)
        e2 = BodyWeightEntry(date=date(2026, 1, 2), weight_kg=74.8)
        append_jsonl(p, e1)
        append_jsonl(p, e2)
        entries = read_jsonl(p, BodyWeightEntry)
        assert len(entries) == 2
        assert entries[0].weight_kg == 75.0
        assert entries[1].weight_kg == 74.8

    def test_read_empty_file(self, tmp_path):
        p = tmp_path / "empty.jsonl"
        p.write_text("")
        assert read_jsonl(p, BodyWeightEntry) == []

    def test_read_missing_file(self, tmp_path):
        p = tmp_path / "missing.jsonl"
        assert read_jsonl(p, BodyWeightEntry) == []


class TestMarkdownHelpers:
    def test_write_and_read_md(self, tmp_path):
        p = tmp_path / "doc.md"
        write_md(p, "# Title\n\nContent here.")
        assert read_md(p) == "# Title\n\nContent here."

    def test_read_missing_md(self, tmp_path):
        p = tmp_path / "missing.md"
        assert read_md(p) == ""
