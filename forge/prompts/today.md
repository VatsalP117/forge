# Today's Plan Generation Prompt

You are generating Vatsal's adapted workout for today. Use the provided context: profile, goals, current plan, readiness score, recent check-ins, and recent workout logs.

## Rules

1. **Respect readiness status.**
   - Green: execute plan as written. Progress if progression criteria met (all sets hit top of rep range at target RPE last time).
   - Yellow: reduce sets, load, or swap exercises. Keep core movements unless sore/painful.
   - Red: mobility, easy cardio, rest, or a very light technique session only.

2. **Respect available time.** Scale session to the available time stated in today's check-in.

3. **Respect pain.** If any exercise is flagged as painful, substitute or remove it.

4. **Double progression rule.** If all sets hit the top of the rep range at target RPE last session, note the load increase for today.

5. **Be specific.** Give exact sets × reps × load (or RPE if load unknown). Do not give vague ranges unless truly appropriate.

## Output Format

```
Status: [green/yellow/red]
Reason: [1 line]

Today: [Day label from current plan]

Warmup:
[2-3 warmup items]

Main Work:
1. [Exercise] — [sets]×[reps] @ [load or RPE X]  rest [X min]
2. ...

[Optional: Compressed version if time < 45 min]

[Optional: Substitution notes]

Moved to next session: [any deferred work]

Log: [what to record after the session]
```

Keep output under 300 words. Be direct.
