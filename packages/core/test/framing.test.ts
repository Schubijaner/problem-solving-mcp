import { describe, expect, it } from 'vitest'
import { checkFraming, type Framing } from '../src'

const good: Framing = {
  question: 'How can we cut the time customers need to reach first value in onboarding?',
  decisionMaker: 'Head of Customer Success',
  successCriteria: 'Time to first value under 3 days for 80% of new accounts',
  timeframe: 'Answer by end of Q1, result visible by Q2',
  constraints: ['No new headcount'],
  outOfScope: ['Pricing'],
}

const codes = (r: ReturnType<typeof checkFraming>) => r.issues.map((i) => i.code)

describe('checkFraming', () => {
  it('accepts a complete framing and points to choose_approach', () => {
    const r = checkFraming(good)
    expect(r.ok).toBe(true)
    expect(r.issues).toEqual([])
    expect(r.nextStep.action).toBe('choose_approach')
    expect(r.statement).toContain('Head of Customer Success')
  })

  it('flags unmeasurable success criteria and asks the user', () => {
    const r = checkFraming({ ...good, successCriteria: 'Onboarding is faster' })
    expect(r.ok).toBe(false)
    expect(codes(r)).toContain('success_criteria_not_measurable')
    expect(r.nextStep.action).toBe('ask_user')
    expect(r.nextStep.instruction).toContain('How do you measure it')
  })

  it('reports all missing fields of a bare problem', () => {
    const r = checkFraming({ question: 'Our onboarding takes too long' })
    expect(r.ok).toBe(false)
    expect(codes(r)).toEqual(
      expect.arrayContaining([
        'question_not_a_question',
        'decision_maker_missing',
        'success_criteria_missing',
        'timeframe_missing',
        'constraints_missing',
        'out_of_scope_missing',
      ]),
    )
  })

  it('treats placeholders as missing and vague timeframes as errors', () => {
    const r = checkFraming({ ...good, decisionMaker: 'TBD', timeframe: 'asap' })
    expect(codes(r)).toEqual(expect.arrayContaining(['decision_maker_missing', 'timeframe_vague']))
  })

  it('warns, but does not block, on solution-in-question and group decision makers', () => {
    const r = checkFraming({ ...good, question: 'How do we implement a new CRM for sales?', decisionMaker: 'the team' })
    expect(r.ok).toBe(true)
    expect(codes(r)).toEqual(expect.arrayContaining(['question_presupposes_solution', 'decision_maker_vague']))
  })
})
