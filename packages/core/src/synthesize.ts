import { hasErrors, type Issue, type NextStep } from './types'
import { isBlankOrPlaceholder, quote, similarity, wordCount } from './text'

export interface SynthesisArgument {
  /** Key argument, phrased as a statement */
  point: string
  evidence: string[]
}

export interface Synthesis {
  /** The answer to the framed question, first */
  governingThought: string
  situation?: string
  complication?: string
  /** The framed question */
  question?: string
  arguments: SynthesisArgument[]
  /** What the decision maker has to decide or do, by when */
  decisionNeeded?: string
}

export interface SynthesisResult {
  ok: boolean
  issues: Issue[]
  markdown: string
  nextStep: NextStep
}

const HEDGES = /\b(it depends|depending on|maybe|perhaps|possibly|might|could be|it seems|somewhat|to some extent|various factors)\b/i
const ARGUMENT_HAS_STATEMENT = 4

export function checkSynthesis(input: Synthesis): SynthesisResult {
  const issues: Issue[] = []
  const gt = input.governingThought?.trim() ?? ''

  if (isBlankOrPlaceholder(gt)) {
    issues.push({
      code: 'governing_thought_missing',
      severity: 'error',
      path: 'governingThought',
      message: 'No governing thought. The synthesis starts with the answer.',
    })
  } else {
    if (gt.endsWith('?')) {
      issues.push({
        code: 'governing_thought_is_question',
        severity: 'error',
        path: 'governingThought',
        message: 'The governing thought is a question. It must be the answer.',
      })
    }
    if (wordCount(gt) > 50) {
      issues.push({
        code: 'governing_thought_too_long',
        severity: 'warning',
        path: 'governingThought',
        message: 'The governing thought has more than 50 words. The answer should fit in one or two sentences.',
      })
    }
    if (HEDGES.test(gt)) {
      issues.push({
        code: 'governing_thought_hedged',
        severity: 'warning',
        path: 'governingThought',
        message: 'The answer is hedged ("it depends", "maybe", ...). Say what it depends on and give the answer for the likely case, or finish the analysis first.',
      })
    }
    if (input.question?.trim() && similarity(gt, input.question) > 0.7) {
      issues.push({
        code: 'governing_thought_restates_question',
        severity: 'warning',
        path: 'governingThought',
        message: 'The governing thought mostly restates the question instead of answering it.',
      })
    }
  }

  const args = input.arguments ?? []
  if (args.length < 2) {
    issues.push({
      code: 'too_few_arguments',
      severity: 'error',
      path: 'arguments',
      message: `${args.length} key argument(s). A pyramid needs 2–5 arguments that together make the answer believable.`,
    })
  } else if (args.length > 5) {
    issues.push({
      code: 'too_many_arguments',
      severity: 'warning',
      path: 'arguments',
      message: `${args.length} arguments. Group them into at most 5; the reader cannot hold more.`,
    })
  }

  args.forEach((arg, idx) => {
    const path = `arguments[${idx}]`
    const point = arg.point?.trim() ?? ''
    if (isBlankOrPlaceholder(point)) {
      issues.push({ code: 'argument_missing', severity: 'error', path, message: `Argument ${idx + 1} is empty.` })
      return
    }
    if (wordCount(point) < ARGUMENT_HAS_STATEMENT) {
      issues.push({
        code: 'argument_is_topic',
        severity: 'warning',
        path,
        message: `${quote(point)} is a topic, not a statement. What about it supports the answer?`,
      })
    }
    const evidence = (arg.evidence ?? []).filter((e) => !isBlankOrPlaceholder(e))
    if (evidence.length === 0) {
      issues.push({
        code: 'argument_without_evidence',
        severity: 'error',
        path,
        message: `${quote(point)} has no evidence. Add numbers, sources or analysis results, or label it as an opinion.`,
      })
    }
  })

  for (let i = 0; i < args.length; i++) {
    for (let j = i + 1; j < args.length; j++) {
      const a = args[i]!.point ?? ''
      const b = args[j]!.point ?? ''
      if (a.trim() && b.trim() && similarity(a, b) >= 0.6) {
        issues.push({
          code: 'arguments_overlap',
          severity: 'warning',
          path: `arguments[${i}],arguments[${j}]`,
          message: `${quote(a)} and ${quote(b)} overlap. Arguments should be distinct (MECE), otherwise one counts twice.`,
        })
      }
    }
  }

  if (isBlankOrPlaceholder(input.situation) || isBlankOrPlaceholder(input.complication)) {
    issues.push({
      code: 'scqa_incomplete',
      severity: 'warning',
      message: 'Situation and/or complication missing. A short SCQA intro tells the reader why the answer matters now.',
    })
  }
  if (isBlankOrPlaceholder(input.decisionNeeded)) {
    issues.push({
      code: 'decision_needed_missing',
      severity: 'warning',
      path: 'decisionNeeded',
      message: 'No decision or next step requested. What should the decision maker do, by when?',
    })
  }

  const ok = !hasErrors(issues)
  return {
    ok,
    issues,
    markdown: ok ? renderSynthesis(input) : '',
    nextStep: ok
      ? {
          action: 'done',
          instruction:
            'Present the markdown to the user as the final answer, answer first. Mention remaining warnings only if they matter for the decision.',
        }
      : {
          action: 'fix_and_retry',
          instruction: 'Fix the errors and call synthesize again. If evidence is missing, the analysis is not finished.',
        },
  }
}

function renderSynthesis(s: Synthesis): string {
  const intro = [
    s.situation?.trim() && `**Situation:** ${s.situation.trim()}`,
    s.complication?.trim() && `**Complication:** ${s.complication.trim()}`,
    s.question?.trim() && `**Question:** ${s.question.trim()}`,
  ].filter(Boolean)
  const args = s.arguments.map((a, i) => {
    const evidence = a.evidence
      .filter((e) => !isBlankOrPlaceholder(e))
      .map((e) => `   - ${e.trim()}`)
      .join('\n')
    return `${i + 1}. **${a.point.trim()}**\n${evidence}`
  })
  return [
    `## ${s.governingThought.trim()}`,
    '',
    ...(intro.length ? [intro.join('  \n'), ''] : []),
    ...args,
    ...(s.decisionNeeded?.trim() ? ['', `**Decision needed:** ${s.decisionNeeded.trim()}`] : []),
  ].join('\n')
}
