export type Severity = 'error' | 'warning'

export interface Issue {
  /** Stable machine-readable code, e.g. `question_not_a_question` */
  code: string
  severity: Severity
  /** Field or tree path the issue refers to */
  path?: string
  message: string
  /** What the agent should ask the user (or itself) to resolve the issue */
  question?: string
}

export type ToolName =
  | 'frame_problem'
  | 'choose_approach'
  | 'get_playbook'
  | 'check_issue_tree'
  | 'prioritize'
  | 'plan_analyses'
  | 'synthesize'

export interface NextStep {
  /** Tool to call next, or a non-tool action */
  action: ToolName | 'ask_user' | 'fix_and_retry' | 'run_analyses' | 'done'
  instruction: string
}

export interface CheckResult {
  /** true when there is no issue with severity `error` */
  ok: boolean
  issues: Issue[]
  nextStep: NextStep
}

export function hasErrors(issues: Issue[]): boolean {
  return issues.some((i) => i.severity === 'error')
}
