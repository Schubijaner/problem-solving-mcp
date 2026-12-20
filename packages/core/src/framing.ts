import { hasErrors, type CheckResult, type Issue } from './types'
import { containsAny, isBlankOrPlaceholder, wordCount } from './text'

export interface Framing {
  /** The question to answer, phrased as a question */
  question: string
  /** Person or role who decides based on the answer */
  decisionMaker?: string
  /** How success is measured: threshold, number or observable outcome */
  successCriteria?: string
  /** By when the answer or the outcome is needed */
  timeframe?: string
  /** Budget, people, technology, regulation, ... */
  constraints?: string[]
  /** What is explicitly not part of this problem */
  outOfScope?: string[]
  /** Optional background */
  context?: string
}

export interface FramingResult extends CheckResult {
  /** Markdown problem statement, only when ok */
  statement?: string
}

const VAGUE_DECISION_MAKERS =
  /^(we|us|the team|team|everyone|everybody|all|management|leadership|stakeholders|the company|company|the business|business|someone|somebody|they|people|users|customers)$/i

const SOLUTION_IN_QUESTION =
  /^how (do|can|should|could|would) (we|i) (implement|build|introduce|roll ?out|migrate to|use|deploy|adopt|buy|launch|set up)\b/i

const MEASURABLE = [
  /\d/,
  /%/,
  /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|half|double|twice)\b/i,
  /\b(at least|at most|under|below|above|over|more than|less than|fewer than|within|no more than|maximum|minimum|max|min)\b/i,
  /\b(go\/no-?go|yes\/no|decision (is|was) made|decided|signed off|approved)\b/i,
]

const VAGUE_OUTCOME = /\b(better|faster|improve[ds]?|good|great|happier|more efficient|optimi[sz]e[ds]?|successful|smoother|easier)\b/i

const TIME_WORDS = [
  /\d/,
  /\b(day|days|week|weeks|month|months|quarter|quarters|year|years|sprint|sprints|end of|eo[dwmqy]|today|tomorrow|tonight|weekend)\b/i,
  /\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(tember)?|oct(ober)?|nov(ember)?|dec(ember)?)\b/i,
  /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
  /\bq[1-4]\b/i,
  /\b(h[12]|next release|release)\b/i,
]

export function checkFraming(input: Framing): FramingResult {
  const issues: Issue[] = []
  const question = input.question?.trim() ?? ''

  // --- question ---
  if (isBlankOrPlaceholder(question)) {
    issues.push({
      code: 'question_missing',
      severity: 'error',
      path: 'question',
      message: 'The question is missing.',
      question: 'What exactly do you want to know or decide? Phrase it as one question.',
    })
  } else {
    if (!question.endsWith('?')) {
      issues.push({
        code: 'question_not_a_question',
        severity: 'error',
        path: 'question',
        message: 'The problem is not phrased as a question. A question makes clear what counts as an answer.',
        question: `Which question should the work answer? E.g. "How can we ...?", "Why does ...?", "Should we ...?"`,
      })
    }
    const questionMarks = (question.match(/\?/g) ?? []).length
    if (questionMarks > 1) {
      issues.push({
        code: 'question_multiple',
        severity: 'warning',
        path: 'question',
        message: 'Contains several questions. Pick the one the decision maker actually needs answered; the others become branches.',
      })
    }
    if (wordCount(question) < 5) {
      issues.push({
        code: 'question_too_short',
        severity: 'warning',
        path: 'question',
        message: 'The question is very short and probably too vague to tell when it is answered.',
        question: 'For whom, about what, and compared to what?',
      })
    }
    if (wordCount(question) > 45) {
      issues.push({
        code: 'question_too_long',
        severity: 'warning',
        path: 'question',
        message: 'The question is long. Move background into `context` and keep one crisp question.',
      })
    }
    if (SOLUTION_IN_QUESTION.test(question)) {
      issues.push({
        code: 'question_presupposes_solution',
        severity: 'warning',
        path: 'question',
        message: 'The question already contains a solution. That rules out alternatives before the problem is understood.',
        question: 'What problem should this solution solve? Ask about the outcome, not the means.',
      })
    }
  }

  // --- decision maker ---
  const dm = input.decisionMaker?.trim() ?? ''
  if (isBlankOrPlaceholder(dm)) {
    issues.push({
      code: 'decision_maker_missing',
      severity: 'error',
      path: 'decisionMaker',
      message: 'No decision maker. Without one, nobody acts on the answer.',
      question: 'Who decides on the changes that follow from the answer? A person or role.',
    })
  } else if (VAGUE_DECISION_MAKERS.test(dm)) {
    issues.push({
      code: 'decision_maker_vague',
      severity: 'warning',
      path: 'decisionMaker',
      message: `${JSON.stringify(dm)} is a group, not someone who decides.`,
      question: 'Which single person or role has the final say?',
    })
  }

  // --- success criteria ---
  const sc = input.successCriteria?.trim() ?? ''
  if (isBlankOrPlaceholder(sc)) {
    issues.push({
      code: 'success_criteria_missing',
      severity: 'error',
      path: 'successCriteria',
      message: 'No success criteria.',
      question: 'How will you know the problem is solved? Name a number, threshold or observable outcome.',
    })
  } else if (!containsAny(sc, MEASURABLE)) {
    issues.push({
      code: 'success_criteria_not_measurable',
      severity: 'error',
      path: 'successCriteria',
      message: VAGUE_OUTCOME.test(sc)
        ? 'successCriteria is not measurable: words like "better" or "faster" need a baseline and a target.'
        : 'successCriteria is not measurable.',
      question: 'How do you measure it, and which value counts as success? E.g. "time to first value under 3 days".',
    })
  }

  // --- timeframe ---
  const tf = input.timeframe?.trim() ?? ''
  if (isBlankOrPlaceholder(tf)) {
    issues.push({
      code: 'timeframe_missing',
      severity: 'error',
      path: 'timeframe',
      message: 'No timeframe.',
      question: 'By when is the answer needed, and by when should the result be visible?',
    })
  } else if (/^(asap|as soon as possible|soon|now|urgent|immediately)$/i.test(tf) || !containsAny(tf, TIME_WORDS)) {
    issues.push({
      code: 'timeframe_vague',
      severity: 'error',
      path: 'timeframe',
      message: `${JSON.stringify(tf)} is not a timeframe you can plan against.`,
      question: 'Which date, week or quarter?',
    })
  }

  // --- constraints & scope ---
  const constraints = (input.constraints ?? []).filter((c) => !isBlankOrPlaceholder(c))
  if (constraints.length === 0) {
    issues.push({
      code: 'constraints_missing',
      severity: 'warning',
      path: 'constraints',
      message: 'No constraints listed. Almost every real problem has some.',
      question: 'What is fixed? Budget, people, technology, regulation, contracts, things that must not change?',
    })
  }
  const outOfScope = (input.outOfScope ?? []).filter((c) => !isBlankOrPlaceholder(c))
  if (outOfScope.length === 0) {
    issues.push({
      code: 'out_of_scope_missing',
      severity: 'warning',
      path: 'outOfScope',
      message: 'Nothing is out of scope. Without explicit limits the analysis tends to sprawl.',
      question: 'What will you deliberately not look at?',
    })
  }

  const ok = !hasErrors(issues)
  const userQuestions = issues.filter((i) => i.question).map((i) => i.question!)
  return {
    ok,
    issues,
    nextStep: ok
      ? {
          action: 'choose_approach',
          instruction:
            'The framing holds. Call choose_approach with the question and its characteristics. ' +
            (issues.length ? 'Mention the remaining warnings to the user, but do not block on them.' : ''),
        }
      : {
          action: 'ask_user',
          instruction:
            'Do not analyze or propose solutions yet. Ask the user the open questions below, ' +
            'then call frame_problem again with the improved framing.\n- ' +
            userQuestions.join('\n- '),
        },
    statement: ok
      ? renderStatement({ ...input, decisionMaker: dm, successCriteria: sc, timeframe: tf, constraints, outOfScope })
      : undefined,
  }
}

function renderStatement(f: Required<Omit<Framing, 'context'>> & Pick<Framing, 'context'>): string {
  const list = (items: string[]) => (items.length ? items.map((i) => `- ${i.trim()}`).join('\n') : '- (none)')
  return [
    `## Problem statement`,
    ``,
    `**Question:** ${f.question.trim()}`,
    ``,
    `| | |`,
    `|---|---|`,
    `| Decision maker | ${f.decisionMaker.trim()} |`,
    `| Success criteria | ${f.successCriteria.trim()} |`,
    `| Timeframe | ${f.timeframe.trim()} |`,
    ``,
    ...(f.context?.trim() ? [`**Context:** ${f.context.trim()}`, ``] : []),
    `**Constraints**`,
    list(f.constraints),
    ``,
    `**Out of scope**`,
    list(f.outOfScope),
  ].join('\n')
}
