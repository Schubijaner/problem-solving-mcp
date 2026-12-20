import { describe, expect, it } from 'vitest'
import { checkSynthesis, planAnalyses } from '../src'

describe('planAnalyses', () => {
  it('requires a kill criterion and returns a work plan', () => {
    const ok = planAnalyses([
      {
        hypothesis: 'Manual SSO setup adds more than 2 days to onboarding',
        analysis: 'Compare time to first value of SSO vs non-SSO accounts over the last 6 months',
        dataSource: 'CRM onboarding timestamps',
        killCriterion: 'Difference below 0.5 days',
      },
    ])
    expect(ok.ok).toBe(true)
    expect(ok.markdown).toContain('| 1 | Manual SSO setup')
    expect(ok.nextStep.action).toBe('run_analyses')

    const bad = planAnalyses([{ hypothesis: 'SSO is slow?', analysis: 'look into it', killCriterion: '' }])
    expect(bad.ok).toBe(false)
    expect(bad.issues.map((i) => i.code)).toEqual(
      expect.arrayContaining(['kill_criterion_missing', 'analysis_vague', 'hypothesis_is_question', 'data_source_missing']),
    )
  })
})

describe('checkSynthesis', () => {
  const good = {
    governingThought: 'Automate SSO setup first: it removes 2 of the 5 onboarding days at low cost.',
    situation: 'Onboarding takes 5 days on average.',
    complication: 'Churn in the first 90 days doubled since onboarding got longer.',
    question: 'How can we cut time to first value below 3 days?',
    arguments: [
      { point: 'Manual SSO setup is the largest single delay', evidence: ['2.1 days median wait for IT'] },
      { point: 'Automation needs only two weeks of engineering', evidence: ['Estimate from platform team'] },
      { point: 'Customers without SSO already reach value in 2.5 days', evidence: ['CRM data, n=140'] },
    ],
    decisionNeeded: 'Head of CS approves two engineering weeks in January.',
  }

  it('accepts an answer-first pyramid and renders it', () => {
    const r = checkSynthesis(good)
    expect(r.ok).toBe(true)
    expect(r.issues).toEqual([])
    expect(r.markdown.startsWith('## Automate SSO setup first')).toBe(true)
    expect(r.nextStep.action).toBe('done')
  })

  it('rejects questions as answers, missing evidence and single arguments', () => {
    const r = checkSynthesis({
      governingThought: 'Should we automate SSO?',
      arguments: [{ point: 'Costs', evidence: [] }],
    })
    expect(r.ok).toBe(false)
    expect(r.issues.map((i) => i.code)).toEqual(
      expect.arrayContaining([
        'governing_thought_is_question',
        'too_few_arguments',
        'argument_without_evidence',
        'argument_is_topic',
        'scqa_incomplete',
        'decision_needed_missing',
      ]),
    )
  })

  it('warns about hedged answers', () => {
    const r = checkSynthesis({ ...good, governingThought: 'It depends, maybe automate SSO.' })
    expect(r.issues.map((i) => i.code)).toContain('governing_thought_hedged')
  })
})
