---
id: root-cause
title: Root cause analysis (5 Whys, fishbone)
when_to_use: Something broke, got worse or keeps happening, and the cause is not known
signals: ["why", "broke", "failed", "failure", "outage", "incident", "keeps happening", "again", "dropped", "declined", "error", "defect", "churn"]
fits: ["cause_unknown", "recurring_problem"]
avoid_when: Nothing is broken and the task is to choose between options or design something new
---
## Steps

1. Describe the symptom precisely: what happened, where, since when, how often, how big. Also
   write down where it does **not** happen; the contrast often points at the cause.
2. Collect possible causes with a fishbone: one bone per category that fits the domain, e.g.
   people, process, technology, data, environment, suppliers.
3. Turn the fishbone into an issue tree (categories as branches, concrete causes as leaves with
   hypotheses) and run `check_issue_tree`.
4. For the most likely causes, ask "why?" repeatedly until you reach something you can change
   and that explains all the facts. Usually 3 to 5 steps.
5. Verify the root cause with data: does it explain when the problem occurs **and** when it
   does not? Plan the check with `plan_analyses`.
6. Separate the fix for the symptom (containment) from the fix for the cause.

## Checkpoints

- The symptom is described with numbers and a time window.
- Each "why" step is backed by a fact, not by a guess dressed up as one.
- The root cause explains the cases where the problem does not occur.
- The chain ends at something actionable, not at "human error" or "bad luck".

## Output template

```
Symptom: <what, where, since when, how much>
Does not occur: <where/when not>
Why 1: <...> (evidence: ...)
Why 2: <...> (evidence: ...)
...
Root cause: <...>
Containment: <...>
Fix: <...>
```

## Pitfalls

- Stopping at the first plausible cause.
- One linear chain when several causes interact; branch the whys when needed.
- Blaming people instead of the system that let the error through.
- Fixing the symptom and calling it done.
