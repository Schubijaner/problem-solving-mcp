---
id: prioritization
title: Prioritization (impact/effort, 80/20)
when_to_use: Many possible causes, levers or tasks, limited time or budget, need to focus
signals: ["prioritize", "focus", "which first", "too many", "backlog", "roadmap", "where to start", "quick wins"]
fits: ["many_candidates", "time_pressure"]
avoid_when: There are only one or two options, or the options are not comparable yet
---
## Steps

1. List the candidates: usually the leaves of a checked issue tree.
2. Score each on impact (1–5), effort (1–5) and confidence (1–5). Write one sentence of
   reasoning per score; the reasoning is worth more than the number.
3. Run `prioritize`. It sorts by expected value per effort and returns the cut that covers about
   80 % of the total impact.
4. Check the result against common sense: is a clear must-do missing from the focus set? If so,
   the scores are wrong, not the method.
5. Decide explicitly what you will **not** do and say it to the decision maker.

## Checkpoints

- Scores are relative to each other, not absolute; use the full scale.
- Low-confidence, high-impact items get a cheap analysis first instead of a full project.
- The focus set is small enough to actually work on with the available capacity.
- The "not now" list is written down.

## Output template

```
| # | Candidate | Impact | Effort | Confidence | Score | Quadrant |
|---|-----------|--------|--------|------------|-------|----------|
Focus (80/20): ...
Not now: ...
```

## Pitfalls

- Everything scored 4 or 5: no discrimination, no prioritization.
- Effort measured only in money and not in time, attention or risk.
- Prioritizing before the tree is complete: the best lever may be missing.
- Quick wins crowding out the one item that actually matters.
