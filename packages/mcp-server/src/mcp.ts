import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { createServer } from './server'

export const MCP_PATH = '/mcp'

/** Largest accepted POST body. A full framing, tree and MECE answers stay far below this. */
export const MAX_BODY_BYTES = 128 * 1024

/**
 * Stateless Streamable HTTP: a new server and transport per request, nothing shared between users.
 * Without sessions there is no server-initiated stream, so GET and DELETE are not supported.
 */
export async function handleMcpRequest(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null }), {
      status: 405,
      headers: { 'content-type': 'application/json', allow: 'POST' },
    })
  }
  const server = createServer()
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: MAX_BODY_BYTES,
  })
  await server.connect(transport)
  return transport.handleRequest(request)
}
