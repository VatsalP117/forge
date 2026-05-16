"""OpenAI-compatible AI client for Forge."""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

from forge.storage import default_forge_dir

load_dotenv()
load_dotenv(default_forge_dir() / ".env", override=False)


def get_client():
    """Return an OpenAI client (lazy import so CLI is fast when not needed)."""
    from openai import OpenAI

    return OpenAI(
        api_key=os.environ.get("OPENAI_API_KEY", ""),
        base_url=get_base_url(),
    )


def get_base_url() -> str:
    return os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1")


def get_model() -> str:
    return os.environ.get("OPENAI_MODEL", "gpt-4o")


def is_deepseek() -> bool:
    return "deepseek.com" in get_base_url().lower()


def load_prompt(name: str) -> str:
    """Load a prompt file from prompts/. Falls back to built-in default."""
    from forge.storage import prompt_path

    p = prompt_path(name)
    if p.exists():
        return p.read_text()
    # Fall back to package-bundled prompts
    builtin = Path(__file__).parent / "prompts" / f"{name}.md"
    if builtin.exists():
        return builtin.read_text()
    return ""


def chat(
    *,
    system: str,
    user: str,
    model: str | None = None,
    temperature: float = 0.4,
    max_tokens: int = 2048,
    thinking: bool = False,
) -> str:
    """Send a chat completion request and return the response text."""
    client = get_client()
    request = {
        "model": model or get_model(),
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "max_tokens": max_tokens,
    }

    if is_deepseek():
        request["extra_body"] = {
            "thinking": {"type": "enabled" if thinking else "disabled"},
        }
        if thinking:
            request["reasoning_effort"] = "high"
        else:
            request["temperature"] = temperature
    else:
        request["temperature"] = temperature

    response = client.chat.completions.create(**request)
    return response.choices[0].message.content or ""
