import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { chooseApproach, parseModule, parseModules } from '../src'

const dir = join(__dirname, '..', '..', '..', 'modules')
const raw = Object.fromEntries(
  readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => [f, readFileSync(join(dir, f), 'utf8')]),
)
const modules = parseModules(raw)

describe('modules', () => {
  it('parses every playbook with the required sections', () => {
    expect(Object.keys(modules).length).toBeGreaterThanOrEqual(5)
    for (const [file, m] of Object.entries(raw)) {
      const parsed = parseModule(m, file)
      expect(file).toBe(`${parsed.id}.md`)
      for (const section of ['## Steps', '## Checkpoints', '## Output template', '## Pitfalls']) {
        expect(parsed.body, `${file} ${section}`).toContain(section)
      }
    }
  })

  it('rejects unknown traits and missing frontmatter', () => {
    expect(() => parseModule('# no frontmatter')).toThrow(/frontmatter/)
    expect(() =>
      parseModule('---\nid: x\ntitle: X\nwhen_to_use: a\navoid_when: b\nfits: ["nope"]\n---\nbody'),
    ).toThrow(/unknown trait/)
  })
})

describe('chooseApproach', () => {
  it('recommends root cause analysis for an incident', () => {
    const r = chooseApproach(modules, {
      problem: 'Why did checkout conversion drop 20% since the last release?',
      traits: ['cause_unknown'],
    })
    expect(r.recommended.id).toBe('root-cause')
    expect(r.sequence[0]).toBe('root-cause')
    expect(r.sequence.at(-1)).toBe('pyramid-synthesis')
    expect(r.nextStep.action).toBe('get_playbook')
  })

  it('recommends a decision matrix when options are compared', () => {
    const r = chooseApproach(modules, {
      problem: 'Should we build or buy our billing system?',
      traits: ['choose_between_options', 'multiple_criteria'],
    })
    expect(r.recommended.id).toBe('decision-matrix')
  })

  it('prefers hypothesis-driven with a first answer and time pressure', () => {
    const r = chooseApproach(modules, {
      problem: 'Should we drop the free plan by March?',
      traits: ['has_hypothesis', 'time_pressure', 'high_domain_knowledge'],
    })
    expect(r.recommended.id).toBe('hypothesis-driven')
  })

  it('falls back to the issue tree without signals', () => {
    const r = chooseApproach(modules, { problem: 'Our onboarding takes too long' })
    expect(r.recommended.id).toBe('issue-tree')
    expect(r.matrix).toHaveLength(Object.keys(modules).length)
  })

  it('never recommends the synthesis as main approach unless the analysis is done', () => {
    const r = chooseApproach(modules, { problem: 'Summarize and present a recommendation report' })
    expect(r.recommended.id).not.toBe('pyramid-synthesis')
    const done = chooseApproach(modules, { problem: 'Summarize the findings', traits: ['communicate_result'] })
    expect(done.recommended.id).toBe('pyramid-synthesis')
  })
})
