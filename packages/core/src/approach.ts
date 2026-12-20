import type { NextStep } from './types'
import type { PlaybookModule, Trait } from './modules'

export interface ApproachInput {
  /** The framed question (and optionally a short description of the problem) */
  problem: string
  /** Characteristics the model recognized in the problem */
  traits?: Trait[]
}

export interface ApproachScore {
  id: string
  title: string
  score: number
  reasons: string[]
}

export interface ApproachResult {
  recommended: ApproachScore
  alternatives: ApproachScore[]
  /** Suggested order of playbooks for the whole problem */
  sequence: string[]
  /** All approaches with when/avoid, so the model can overrule the ranking with reasons */
  matrix: { id: string; title: string; when_to_use: string; avoid_when: string }[]
  nextStep: NextStep
}

const TRAIT_WEIGHT = 3
const SIGNAL_WEIGHT = 1
const MAX_SIGNAL_POINTS = 3
const DEFAULT_ID = 'issue-tree'

/** Playbooks that only make sense as a later step, never as the main approach on their own. */
const LATE_STAGE: Record<string, Trait> = {
  'pyramid-synthesis': 'communicate_result',
  prioritization: 'many_candidates',
}

function signalMatches(text: string, signal: string): boolean {
  const s = signal.toLowerCase()
  if (s !== s.trim()) return ` ${text} `.includes(s) // padded signals like " vs " match literally
  const escaped = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^\\p{L}])${escaped}([^\\p{L}]|$)`, 'u').test(text)
}

export function chooseApproach(
  modules: Record<string, PlaybookModule>,
  input: ApproachInput,
): ApproachResult {
  const text = input.problem.toLowerCase()
  const traits = new Set(input.traits ?? [])

  const scores: ApproachScore[] = Object.values(modules).map((m) => {
    const reasons: string[] = []
    let score = 0
    const matchedTraits = m.fits.filter((t) => traits.has(t))
    if (matchedTraits.length) {
      score += matchedTraits.length * TRAIT_WEIGHT
      reasons.push(`fits ${matchedTraits.join(', ')}`)
    }
    const matchedSignals = m.signals.filter((s) => signalMatches(text, s))
    if (matchedSignals.length) {
      score += Math.min(matchedSignals.length, MAX_SIGNAL_POINTS) * SIGNAL_WEIGHT
      reasons.push(`wording matches ${matchedSignals.map((s) => JSON.stringify(s.trim())).join(', ')}`)
    }
    const requiredTrait = LATE_STAGE[m.id]
    if (requiredTrait && !traits.has(requiredTrait)) {
      score = Math.min(score, 0)
      reasons.push(`usually a later step (needs ${requiredTrait})`)
    }
    if (m.id === 'hypothesis-driven' && traits.has('low_domain_knowledge')) {
      score -= TRAIT_WEIGHT
      reasons.push('little domain knowledge: weak basis for a first hypothesis')
    }
    return { id: m.id, title: m.title, score, reasons }
  })

  scores.sort((a, b) => b.score - a.score || (a.id === DEFAULT_ID ? -1 : b.id === DEFAULT_ID ? 1 : 0))

  let recommended = scores[0]!
  if (recommended.score <= 0) {
    const fallback = scores.find((s) => s.id === DEFAULT_ID) ?? recommended
    recommended = {
      ...fallback,
      reasons: [...fallback.reasons, 'no strong signal: decomposing the question is the safe default'],
    }
  }
  const alternatives = scores.filter((s) => s.id !== recommended.id && s.score > 0)

  const sequence = buildSequence(recommended.id, modules, traits)

  return {
    recommended,
    alternatives,
    sequence,
    matrix: Object.values(modules).map(({ id, title, when_to_use, avoid_when }) => ({
      id,
      title,
      when_to_use,
      avoid_when,
    })),
    nextStep: {
      action: 'get_playbook',
      instruction:
        `Call get_playbook("${recommended.id}") and follow its steps. ` +
        'If the matrix shows a better fit for reasons the scoring cannot see, pick that one and tell the user why. ' +
        `Planned sequence: ${sequence.join(' → ')}.`,
    },
  }
}

/** Typical order of playbooks, starting with the main approach and ending with the synthesis. */
const FOLLOW_UPS: Record<string, string[]> = {
  'issue-tree': ['prioritization'],
  'root-cause': ['prioritization'],
  'hypothesis-driven': [],
  prioritization: [],
  'decision-matrix': [],
  'pyramid-synthesis': [],
}

function buildSequence(primary: string, modules: Record<string, PlaybookModule>, traits: Set<Trait>): string[] {
  const ids = [primary, ...(FOLLOW_UPS[primary] ?? [])]
  if (traits.has('many_candidates')) ids.push('prioritization')
  ids.push('pyramid-synthesis')
  return [...new Set(ids)].filter((id) => modules[id])
}
