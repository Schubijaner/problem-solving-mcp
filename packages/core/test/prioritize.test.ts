import { describe, expect, it } from 'vitest'
import { prioritize } from '../src'

const items = [
  { label: 'SSO setup by hand', impact: 5, effort: 2, confidence: 4, rationale: 'r' },
  { label: 'Data import errors', impact: 4, effort: 3, confidence: 3, rationale: 'r' },
  { label: 'Training slots', impact: 2, effort: 1, confidence: 4, rationale: 'r' },
  { label: 'Contract handover', impact: 1, effort: 4, confidence: 2, rationale: 'r' },
  { label: 'New onboarding app', impact: 5, effort: 5, confidence: 1, rationale: 'r' },
]

describe('prioritize', () => {
  it('ranks by expected impact per effort and cuts at 80 %', () => {
    const r = prioritize(items)
    expect(r.ok).toBe(true)
    expect(r.ranked.map((x) => x.label)).toEqual([
      'SSO setup by hand',
      'Training slots',
      'Data import errors',
      'New onboarding app',
      'Contract handover',
    ])
    expect(r.focus).toEqual(['SSO setup by hand', 'Training slots', 'Data import errors'])
    expect(r.focusCoverage).toBeGreaterThanOrEqual(0.8)
    expect(r.ranked[0]!.quadrant).toBe('quick_win')
    expect(r.ranked.find((x) => x.label === 'New onboarding app')!.validateFirst).toBe(true)
    expect(r.issues.map((i) => i.code)).toContain('high_impact_outside_focus')
    expect(r.markdown).toContain('**Not now:** New onboarding app, Contract handover')
    expect(r.nextStep.action).toBe('plan_analyses')
  })

  it('rejects out-of-range scores and duplicates', () => {
    const r = prioritize([
      { label: 'A', impact: 6, effort: 1, confidence: 1 },
      { label: 'a', impact: 1, effort: 1, confidence: 1 },
    ])
    expect(r.ok).toBe(false)
    expect(r.issues.map((i) => i.code)).toEqual(expect.arrayContaining(['score_out_of_range', 'duplicate_item']))
  })

  it('warns about inflated scores', () => {
    const r = prioritize([
      { label: 'A', impact: 5, effort: 2, confidence: 3 },
      { label: 'B', impact: 4, effort: 3, confidence: 3 },
      { label: 'C', impact: 5, effort: 1, confidence: 3 },
    ])
    expect(r.issues.map((i) => i.code)).toEqual(expect.arrayContaining(['impact_inflated', 'rationale_missing']))
  })
})
