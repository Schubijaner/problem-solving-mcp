---
id: issue-tree
title: Issue tree / MECE decomposition
when_to_use: Broad or fuzzy question, no solid first answer yet, several people or areas involved
signals: ["how can we", "how do we", "improve", "increase", "reduce", "grow", "where", "what drives"]
fits: ["open_question", "low_domain_knowledge", "complex_system"]
avoid_when: The cause is already narrowed down to one mechanism, or a quick yes/no decision is needed
---
## Steps

1. Write the framed question at the root of the tree, exactly as agreed in `frame_problem`.
2. Choose one splitting logic for the first level and say it out loud: a formula
   (revenue = volume × price), a process (before / during / after), segments (customer type,
   region) or opposites (internal / external). Mixing logics on one level is the most common
   cause of overlaps.
3. Split each branch again until every leaf is small enough that one analysis can answer it.
   Three levels are usually enough.
4. Write a hypothesis on every leaf: a statement that can be true or false, not a topic.
   "Setup takes long because SSO is configured by hand" instead of "SSO".
5. Run `check_issue_tree`. Fix the structural issues, answer the MECE questions, repeat until it
   passes.
6. Hand the leaves to `prioritize`.

## Checkpoints

- Every level uses one splitting logic, and you can name it.
- Siblings do not overlap: a concrete case belongs to exactly one branch.
- Siblings are complete: no realistic case falls under none of them.
- No node has a single child (a single child is a rename, not a split).
- 2 to 5 children per node; more means a missing intermediate level.
- Every leaf carries a testable hypothesis.

## Output template

```
<Root question>
├─ <Branch A>  (splitting logic: ...)
│  ├─ <Leaf A1> → H: <hypothesis>
│  └─ <Leaf A2> → H: <hypothesis>
└─ <Branch B>
   ├─ <Leaf B1> → H: <hypothesis>
   └─ <Leaf B2> → H: <hypothesis>
```

## Pitfalls

- Topic trees: leaves are nouns ("Pricing", "Tools") instead of questions or hypotheses.
- Org-chart trees: splitting by department because that is how the company is organized, not
  because that is where the problem lives.
- Catch-all branches ("Other", "Misc") that hide incompleteness.
- Going deep on the branch you already like before the first level is complete.
