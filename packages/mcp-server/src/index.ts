import { MCP_PATH, handleMcpRequest } from './mcp'

// Worker entry. Only the default export: every named export here would be treated as an entrypoint.
export default {
  async fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (pathname === MCP_PATH || pathname === `${MCP_PATH}/`) return handleMcpRequest(request)
    return new Response('Not found. The MCP endpoint is /mcp', { status: 404 })
  },
} satisfies ExportedHandler
