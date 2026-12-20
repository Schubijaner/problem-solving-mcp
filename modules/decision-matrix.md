---
id: decision-matrix
title: Decision matrix for choosing between options
when_to_use: Two or more concrete options exist and several criteria matter
signals: ["versus", " vs ", "choose", "which option", "alternatives", "compare", "select", "vendor", "make or buy", "build or buy"]
fits: ["choose_between_options", "multiple_criteria"]
avoid_when: The options are not yet known, or one criterion clearly dominates all others
---
## Steps

1. List the options, including "do nothing" as a baseline.
2. Agree on the criteria with the decision maker **before** scoring: what makes an option good?
   Derive them from the success criteria in the framing.
3. Mark knock-out criteria (must-haves) separately; options that fail them are out.
4. Weight the remaining criteria so the weights add up to 100 %.
5. Score every option on every criterion (1–5) with one sentence of reasoning.
6. Compute the weighted scores, then test the result: does the ranking change if the top weight
   moves by ±10 %? If yes, the decision is close; say so.
7. Hand the result to `synthesize`.

## Checkpoints

- Criteria and weights were fixed before anyone looked at the scores.
- Criteria do not overlap (e.g. "cost" and "price" counted twice).
- "Do nothing" is on the list.
- The sensitivity check is documented.

## Output template

```
Knock-out: <criteria> → excluded: <options>

| Criterion (weight) | Option A | Option B | Do nothing |
|--------------------|----------|----------|------------|
| ... (40 %)         | 4        | 3        | 1          |
| Weighted total     | 3.6      | 3.1      | 1.4        |

Sensitivity: <does the ranking hold?>
```

## Pitfalls

- Reverse-engineering weights until the favourite wins.
- False precision: a 3.62 vs 3.58 difference is a tie.
- Forgetting the cost of switching or the risk of an option.
- Too many criteria; 4 to 7 are usually enough.
