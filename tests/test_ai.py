"""Tests for AI client request configuration."""

from __future__ import annotations

from types import SimpleNamespace

from forge import ai


class FakeCompletions:
    def __init__(self) -> None:
        self.request = None

    def create(self, **kwargs):
        self.request = kwargs
        message = SimpleNamespace(content="ok")
        choice = SimpleNamespace(message=message)
        return SimpleNamespace(choices=[choice])


class FakeClient:
    def __init__(self) -> None:
        self.completions = FakeCompletions()
        self.chat = SimpleNamespace(completions=self.completions)


def test_deepseek_defaults_to_non_thinking(monkeypatch):
    client = FakeClient()
    monkeypatch.setenv("OPENAI_BASE_URL", "https://api.deepseek.com")
    monkeypatch.setenv("OPENAI_MODEL", "deepseek-v4-flash")
    monkeypatch.setattr(ai, "get_client", lambda: client)

    result = ai.chat(system="system", user="user", temperature=0.2)

    assert result == "ok"
    assert client.completions.request["model"] == "deepseek-v4-flash"
    assert client.completions.request["temperature"] == 0.2
    assert client.completions.request["extra_body"] == {"thinking": {"type": "disabled"}}
    assert "reasoning_effort" not in client.completions.request


def test_deepseek_thinking_omits_temperature(monkeypatch):
    client = FakeClient()
    monkeypatch.setenv("OPENAI_BASE_URL", "https://api.deepseek.com")
    monkeypatch.setattr(ai, "get_client", lambda: client)

    ai.chat(system="system", user="user", temperature=0.2, thinking=True)

    assert client.completions.request["extra_body"] == {"thinking": {"type": "enabled"}}
    assert client.completions.request["reasoning_effort"] == "high"
    assert "temperature" not in client.completions.request


def test_non_deepseek_does_not_send_thinking_config(monkeypatch):
    client = FakeClient()
    monkeypatch.setenv("OPENAI_BASE_URL", "https://api.openai.com/v1")
    monkeypatch.setattr(ai, "get_client", lambda: client)

    ai.chat(system="system", user="user", thinking=True)

    assert "extra_body" not in client.completions.request
    assert "reasoning_effort" not in client.completions.request
