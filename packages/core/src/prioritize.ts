import { hasErrors, type Issue, type NextStep } from './types'
import { isBlankOrPlaceholder, normalize } from './text'

export interface PriorityItem {
  /** Tree path or any id, e.g. "1.2" */
  id?: string
  label: string
  hypothesis?: string
  /** 1 (minor) – 5 (decisive) */
  impact: number
  /** 1 (hours) – 5 (months) */
  effort: number
  /** 1 (guess) – 5 (backed by data) */
  confidence: number
  rationale?: string
}

export type Quadrant = 'quick_win' | 'big_bet' | 'fill_in' | 'money_pit'

export interface RankedItem extends PriorityItem {
  rank: number
  /** impact × confidence / 5: impact you can expect given what you know */
  expectedImpact: number
  /** expectedImpact / effort */
  score: number
  quadrant: Quadrant
  inFocus: boolean
  /** high impact but low confidence: validate cheaply before investing */
  validateFirst: boolean
}

export interface PrioritizeOptions {
  /** Share of total expected impact the focus set should cover (default 0.8) */
  focusShare?: number
}

export interface PrioritizeResult {
  ok: boolean
  issues: Issue[]
  ranked: RankedItem[]
  focus: string[]
  notNow: string[]
  /** Share of total expected impact covered by the focus set */
  focusCoverage: number
  markdown: string
  nextStep: NextStep
}

const QUADRANT_LABEL: Record<Quadrant, string> = {
  quick_win: 'Quick win',
  big_bet: 'Big bet',
  fill_in: 'Fill-in',
  money_pit: 'Money pit',
}

function quadrant(impact: number, effort: number): Quadrant {
  const highImpact = impact >= 4
  const lowEffort = effort <= 2
  if (highImpact) return lowEffort ? 'quick_win' : 'big_bet'
  return lowEffort ? 'fill_in' : 'money_pit'
}

const round = (n: number) => Math.round(n * 100) / 100

export function prioritize(items: PriorityItem[], options: PrioritizeOptions = {}): PrioritizeResult {
  const focusShare = options.focusShare ?? 0.8
  const issues: Issue[] = []

  items.forEach((item, idx) => {
    const path = item.id ?? `items[${idx}]`
    if (isBlankOrPlaceholder(item.label)) {
      issues.push({ code: 'label_missing', severity: 'error', path, message: `Item ${idx + 1} has no label.` })
    }
    for (const key of ['impact', 'effort', 'confidence'] as const) {
      const v = item[key]
      if (!Number.isInteger(v) || v < 1 || v > 5) {
        issues.push({
          code: 'score_out_of_range',
          severity: 'error',
          path,
          message: `${key} of ${JSON.stringify(item.label)} must be an integer from 1 to 5 (got ${v}).`,
        })
      }
    }
  })

  const seen = new Map<string, number>()
  for (const item of items) {
    const key = normalize(item.label ?? '')
    if (!key) continue
    seen.set(key, (seen.get(key) ?? 0) + 1)
  }
  for (const [key, count] of seen) {
    if (count > 1) {
      issues.push({ code: 'duplicate_item', severity: 'error', message: `"${key}" is listed ${count} times.` })
    }
  }

  if (items.length < 3) {
    issues.push({
      code: 'too_few_items',
      severity: 'warning',
      message: 'Fewer than 3 candidates: there is little to prioritize. Is the tree complete?',
    })
  }
  if (items.length >= 3) {
    const highImpact = items.filter((i) => i.impact >= 4).length
    if (highImpact / items.length > 0.6) {
      issues.push({
        code: 'impact_inflated',
        severity: 'warning',
        message: `${highImpact} of ${items.length} items have impact 4 or 5. Scores are relative: if everything is important, nothing is. Re-score against each other.`,
      })
    }
    for (const key of ['impact', 'effort'] as const) {
      if (new Set(items.map((i) => i[key])).size === 1) {
        issues.push({
          code: 'no_discrimination',
          severity: 'warning',
          message: `All items have the same ${key}. Use the full 1–5 scale relative to each other.`,
        })
      }
    }
  }
  const withoutRationale = items.filter((i) => isBlankOrPlaceholder(i.rationale))
  if (withoutRationale.length) {
    issues.push({
      code: 'rationale_missing',
      severity: 'warning',
      message: `${withoutRationale.length} item(s) without rationale. One sentence per score makes the ranking checkable by the decision maker.`,
    })
  }

  if (hasErrors(issues)) {
    return {
      ok: false,
      issues,
      ranked: [],
      focus: [],
      notNow: [],
      focusCoverage: 0,
      markdown: '',
      nextStep: { action: 'fix_and_retry', instruction: 'Fix the errors and call prioritize again.' },
    }
  }

  const scored = items
    .map((item) => {
      const expectedImpact = (item.impact * item.confidence) / 5
      return { item, expectedImpact, score: expectedImpact / item.effort }
    })
    .sort((a, b) => b.score - a.score || b.expectedImpact - a.expectedImpact)

  const total = scored.reduce((s, x) => s + x.expectedImpact, 0)
  let cumulative = 0
  const ranked: RankedItem[] = scored.map(({ item, expectedImpact, score }, idx) => {
    const inFocus = total > 0 && cumulative / total < focusShare
    cumulative += expectedImpact
    return {
      ...item,
      rank: idx + 1,
      expectedImpact: round(expectedImpact),
      score: round(score),
      quadrant: quadrant(item.impact, item.effort),
      inFocus,
      validateFirst: item.impact >= 4 && item.confidence <= 2,
    }
  })
  const focusItems = ranked.filter((r) => r.inFocus)
  const focusCoverage = total > 0 ? round(focusItems.reduce((s, r) => s + r.expectedImpact, 0) / total) : 0

  if (focusItems.length > 5) {
    issues.push({
      code: 'focus_too_large',
      severity: 'warning',
      message: `The focus set has ${focusItems.length} items. Check whether that fits the available capacity; if not, cut further.`,
    })
  }
  const missedBigBets = ranked.filter((r) => !r.inFocus && r.impact === 5)
  if (missedBigBets.length) {
    issues.push({
      code: 'high_impact_outside_focus',
      severity: 'warning',
      message: `${missedBigBets.map((r) => JSON.stringify(r.label)).join(', ')} has impact 5 but is not in focus (high effort or low confidence). Decide explicitly, e.g. a cheap analysis to raise confidence.`,
    })
  }

  return {
    ok: true,
    issues,
    ranked,
    focus: focusItems.map((r) => r.label),
    notNow: ranked.filter((r) => !r.inFocus).map((r) => r.label),
    focusCoverage,
    markdown: renderPriorities(ranked, focusCoverage),
    nextStep: {
      action: 'plan_analyses',
      instruction:
        'Show the table to the user and name the "not now" list explicitly. Then plan, for each focus item, ' +
        'the analysis that confirms or kills its hypothesis with plan_analyses. Items marked validateFirst need a cheap check first.',
    },
  }
}

function renderPriorities(ranked: RankedItem[], coverage: number): string {
  const rows = ranked.map(
    (r) =>
      `| ${r.rank} | ${r.inFocus ? '**' + r.label + '**' : r.label}${r.validateFirst ? ' ⚠ validate first' : ''} | ${r.impact} | ${r.effort} | ${r.confidence} | ${r.score} | ${QUADRANT_LABEL[r.quadrant]} |`,
  )
  const focus = ranked.filter((r) => r.inFocus).map((r) => r.label)
  const notNow = ranked.filter((r) => !r.inFocus).map((r) => r.label)
  return [
    '| # | Candidate | Impact | Effort | Confidence | Score | Quadrant |',
    '|---|---|---|---|---|---|---|',
    ...rows,
    '',
    `**Focus (${Math.round(coverage * 100)} % of expected impact):** ${focus.join(', ') || '(none)'}`,
    '',
    `**Not now:** ${notNow.join(', ') || '(none)'}`,
  ].join('\n')
}
