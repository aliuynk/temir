/** Minimal JSON-RPC handling for the MCP Streamable HTTP transport. */

export interface JsonRpcMessage {
  jsonrpc: '2.0';
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { code: number; message: string; data?: unknown };
}

export interface ParsedMcpRequest {
  messages: JsonRpcMessage[];
  batch: boolean;
}

export function parseMcpRequest(text: string): ParsedMcpRequest | null {
  try {
    const parsed = JSON.parse(text) as unknown;
    if (Array.isArray(parsed)) return { messages: parsed as JsonRpcMessage[], batch: true };
    if (parsed && typeof parsed === 'object')
      return { messages: [parsed as JsonRpcMessage], batch: false };
  } catch {
    // fall through
  }
  return null;
}

export function toolCallOf(
  message: JsonRpcMessage,
): { id: JsonRpcMessage['id']; name: string } | null {
  if (message.method !== 'tools/call') return null;
  const name = message.params?.name;
  return typeof name === 'string' ? { id: message.id, name } : null;
}

/** A tool result the model can read, so a blocked call does not crash the agent loop. */
export function blockedToolResult(
  id: JsonRpcMessage['id'],
  text: string,
  meta: Record<string, unknown>,
): JsonRpcMessage {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    result: { content: [{ type: 'text', text }], isError: true, _meta: { temir: meta } },
  };
}

function filterResult(message: JsonRpcMessage, allow: (tool: string) => boolean): JsonRpcMessage {
  const tools = message.result?.tools;
  if (!Array.isArray(tools)) return message;
  return {
    ...message,
    result: {
      ...message.result,
      tools: tools.filter((tool) => {
        const name = (tool as { name?: unknown })?.name;
        return typeof name === 'string' && allow(name);
      }),
    },
  };
}

/** Remove tools the agent may not call from a tools/list response (JSON or SSE). */
export function filterToolsList(
  body: string,
  contentType: string,
  allow: (tool: string) => boolean,
): string {
  if (contentType.includes('text/event-stream')) {
    return body
      .split('\n')
      .map((line) => {
        if (!line.startsWith('data:')) return line;
        try {
          const message = JSON.parse(line.slice(5).trim()) as JsonRpcMessage;
          return `data: ${JSON.stringify(filterResult(message, allow))}`;
        } catch {
          return line;
        }
      })
      .join('\n');
  }
  try {
    const parsed = JSON.parse(body) as JsonRpcMessage | JsonRpcMessage[];
    const out = Array.isArray(parsed)
      ? parsed.map((m) => filterResult(m, allow))
      : filterResult(parsed, allow);
    return JSON.stringify(out);
  } catch {
    return body;
  }
}

/** Did the tool call succeed? Looks for a JSON-RPC error or an isError result. */
export function toolCallSucceeded(body: string, contentType: string): boolean {
  const messages: JsonRpcMessage[] = [];
  const push = (text: string) => {
    try {
      const parsed = JSON.parse(text) as JsonRpcMessage | JsonRpcMessage[];
      messages.push(...(Array.isArray(parsed) ? parsed : [parsed]));
    } catch {
      // ignore
    }
  };
  if (contentType.includes('text/event-stream')) {
    for (const line of body.split('\n')) if (line.startsWith('data:')) push(line.slice(5).trim());
  } else push(body);
  const response = messages.find((m) => m.result !== undefined || m.error !== undefined);
  if (!response) return false;
  return !response.error && response.result?.isError !== true;
}
