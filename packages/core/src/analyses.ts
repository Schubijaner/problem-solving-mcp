import { hasErrors, type Issue, type NextStep } from './types'
import { isBlankOrPlaceholder, normalize, similarity, wordCount } from './text'

export interface PlannedAnalysis {
  hypothesis: string
  /** What will be done: the concrete analysis */
  analysis: string
  /** Where the data comes from */
  dataSource?: string
  /** Result that would prove the hypothesis wrong, written down before running the analysis */
  killCriterion: string
  owner?: string
  due?: string
}

export interface AnalysisPlanResult {
  ok: boolean
  issues: Issue[]
  markdown: string
  nextStep: NextStep
}

const VAGUE_ANALYSIS = /^(look into|investigate|check|research|analy[sz]e|review|explore|dig into|think about)\b/i

export function planAnalyses(analyses: PlannedAnalysis[]): AnalysisPlanResult {
  const issues: Issue[] = []

  if (analyses.length === 0) {
    issues.push({
      code: 'no_analyses',
      severity: 'error',
      message: 'No analyses planned. Plan at least one for each focus item from prioritize.',
    })
  }

  analyses.forEach((a, idx) => {
    const path = `analyses[${idx}]`
    const name = JSON.stringify(a.hypothesis?.trim() || `#${idx + 1}`)
    if (isBlankOrPlaceholder(a.hypothesis)) {
      issues.push({ code: 'hypothesis_missing', severity: 'error', path, message: `Analysis ${idx + 1} has no hypothesis.` })
    } else if (a.hypothesis.trim().endsWith('?')) {
      issues.push({
        code: 'hypothesis_is_question',
        severity: 'warning',
        path,
        message: `${name} is a question. A hypothesis is a claim the analysis can confirm or reject.`,
      })
    }
    if (isBlankOrPlaceholder(a.analysis)) {
      issues.push({ code: 'analysis_missing', severity: 'error', path, message: `No analysis for ${name}.` })
    } else if (VAGUE_ANALYSIS.test(a.analysis.trim()) && wordCount(a.analysis) < 6) {
      issues.push({
        code: 'analysis_vague',
        severity: 'warning',
        path,
        message: `"${a.analysis.trim()}" is an activity, not an analysis. Which numbers, compared how, over which period?`,
      })
    }
    if (isBlankOrPlaceholder(a.killCriterion)) {
      issues.push({
        code: 'kill_criterion_missing',
        severity: 'error',
        path,
        message: `No kill criterion for ${name}. Decide before the analysis which result would prove the hypothesis wrong; otherwise every result will look like confirmation.`,
        question: `Which result would make you drop ${name}?`,
      })
    } else if (a.hypothesis && similarity(a.killCriterion, a.hypothesis) > 0.85) {
      issues.push({
        code: 'kill_criterion_restates_hypothesis',
        severity: 'warning',
        path,
        message: `The kill criterion for ${name} just restates the hypothesis. Name a concrete result or threshold.`,
      })
    } else if (!/\d|%|\b(no|none|not|never|less|fewer|more|below|above|under|over|same|equal|without)\b/i.test(a.killCriterion)) {
      issues.push({
        code: 'kill_criterion_vague',
        severity: 'warning',
        path,
        message: `The kill criterion for ${name} has no threshold or comparison. When exactly would you call it disproven?`,
      })
    }
    if (isBlankOrPlaceholder(a.dataSource)) {
      issues.push({
        code: 'data_source_missing',
        severity: 'warning',
        path,
        message: `No data source for ${name}. Does the data exist, and who has it?`,
      })
    }
  })

  const seen = new Set<string>()
  for (const a of analyses) {
    const key = normalize(a.hypothesis ?? '')
    if (!key) continue
    if (seen.has(key)) {
      issues.push({
        code: 'duplicate_hypothesis',
        severity: 'warning',
        message: `"${a.hypothesis.trim()}" is planned twice. Merge the analyses or sharpen the hypotheses.`,
      })
    }
    seen.add(key)
  }

  const ok = !hasErrors(issues)
  return {
    ok,
    issues,
    markdown: ok ? renderPlan(analyses) : '',
    nextStep: ok
      ? {
          action: 'run_analyses',
          instruction:
            'Show the work plan to the user. Run (or have the user run) the analyses, cheapest killing analysis first. ' +
            'Record results honestly, including those that kill a hypothesis. Then write the answer with synthesize.',
        }
      : { action: 'fix_and_retry', instruction: 'Fix the errors and call plan_analyses again.' },
  }
}

function renderPlan(analyses: PlannedAnalysis[]): string {
  const cell = (s?: string) => (s?.trim() ? s.trim().replace(/\|/g, '\\|') : '–')
  return [
    '| # | Hypothesis | Analysis | Data source | Kills it if | Owner | Due |',
    '|---|---|---|---|---|---|---|',
    ...analyses.map(
      (a, i) =>
        `| ${i + 1} | ${cell(a.hypothesis)} | ${cell(a.analysis)} | ${cell(a.dataSource)} | ${cell(a.killCriterion)} | ${cell(a.owner)} | ${cell(a.due)} |`,
    ),
  ].join('\n')
}
