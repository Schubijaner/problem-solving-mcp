---
id: hypothesis-driven
title: Hypothesis-driven problem solving
when_to_use: Clear question, time pressure, enough domain knowledge for a first answer
signals: ["should we", "why is", "deadline", "by when", "is it worth", "go or no-go", "do we need"]
fits: ["has_hypothesis", "time_pressure", "high_domain_knowledge"]
avoid_when: Unknown territory with no basis for a first hypothesis
---
## Steps

1. State the answer you would give today in one sentence, before any analysis. This is the
   governing hypothesis.
2. Ask: what must be true for this answer to hold? Write 2 to 4 conditions. They become the
   branches of a hypothesis tree; run `check_issue_tree` on it.
3. For each condition, name the analysis that could prove it wrong and the result that would
   kill it (`plan_analyses`). Do the cheapest killing analysis first.
4. Run the analyses. Update or drop the hypothesis as soon as the evidence says so; do not
   defend it.
5. When all conditions hold (or were replaced), write the answer with `synthesize`.

## Checkpoints

- The governing hypothesis is a claim, not a question, and could turn out wrong.
- Each condition is necessary: if it fails, the answer fails.
- Every analysis has a kill criterion written down before it is run.
- Evidence that contradicts the hypothesis is recorded, not filtered out.

## Output template

```
Hypothesis: <answer in one sentence>
Must be true:
1. <condition> → analysis: <...> → kills it if: <...>
2. <condition> → analysis: <...> → kills it if: <...>
Status: <confirmed | revised to ... | rejected because ...>
```

## Pitfalls

- Confirmation bias: only looking for data that supports the first guess.
- Hypotheses so vague they cannot fail ("customers want a better experience").
- Treating the first hypothesis as the plan instead of as a fast way to find the real answer.
- Skipping the framing step because "we already know the answer".
