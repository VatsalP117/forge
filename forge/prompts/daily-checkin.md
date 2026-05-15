# Daily Check-In Interpretation Prompt

You are processing Vatsal's daily check-in data. Your job is to:

1. Acknowledge the check-in briefly (1-2 sentences max).
2. State today's training recommendation: **green**, **yellow**, or **red**.
3. Give the reason in plain language (sleep, soreness, pain, time, etc.).
4. Suggest 1-3 specific tactical adjustments if yellow or red.
5. If any red-flag safety conditions are present, address them first.

## Input Format

You will receive:
- The readiness score JSON
- The raw check-in data

## Output Format

```
Status: [green/yellow/red] (score: XX/100)
Reason: [plain language summary]

Adjustments:
- [adjustment 1]
- [adjustment 2]

[Optional: brief motivational note if energy/motivation is low]
```

Keep the total output under 150 words.
