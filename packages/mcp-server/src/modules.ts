import { parseModules } from '@problem-solving-mcp/core'
import { rawModules } from './modules.generated'

/** All playbooks from modules/*.md, parsed once per isolate. */
export const modules = parseModules(rawModules)

export const moduleIds = Object.keys(modules).sort() as [string, ...string[]]
