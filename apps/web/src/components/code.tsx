import { useState, type ReactNode } from 'react';

import { CopyButton, cx } from './ui';

const TOKEN =
  /((?<![:\w])\/\/.*$|(?<![\w&])#.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(import|from|const|await|new|export|return|async|def|with|as|print|true|false|None|True|False)\b/gm;

/** Tiny highlighter: comments, strings, keywords. Enough for setup snippets. */
function highlight(code: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const match of code.matchAll(TOKEN)) {
    const index = match.index ?? 0;
    if (index > last) out.push(code.slice(last, index));
    const [text, comment, string] = match;
    out.push(
      <span
        key={index}
        className={comment ? 'text-[#8a8679] italic' : string ? 'text-[#ffb38a]' : 'text-[#9ec5ff]'}
      >
        {text}
      </span>,
    );
    last = index + text.length;
  }
  if (last < code.length) out.push(code.slice(last));
  return out;
}

export interface Snippet {
  label: string;
  code: string;
}

export function CodeTabs({
  snippets,
  className,
  footer,
}: {
  snippets: Snippet[];
  className?: string;
  footer?: ReactNode;
}) {
  const [active, setActive] = useState(0);
  const current = snippets[active] ?? snippets[0]!;
  return (
    <div
      className={cx(
        'overflow-hidden rounded-2xl border border-[#2c2a27] bg-[#141311] text-[#ece9e1]',
        className,
      )}
    >
      <div className="flex items-center gap-1 border-b border-[#2c2a27] px-2 pt-2">
        {snippets.map((s, i) => (
          <button
            key={s.label}
            onClick={() => setActive(i)}
            className={cx(
              'rounded-t-lg px-3 pt-1.5 pb-2 text-[12.5px] font-medium transition-colors',
              i === active ? 'bg-[#1f1d1a] text-white' : 'text-[#8f8b80] hover:text-[#d6d2c8]',
            )}
          >
            {s.label}
          </button>
        ))}
        <div className="ml-auto pb-1.5">
          <CopyButton
            value={current.code}
            variant="ghost"
            className="!text-[#a8a498] hover:!bg-white/5 hover:!text-white"
          />
        </div>
      </div>
      <pre className="overflow-x-auto bg-[#1f1d1a] p-4 font-mono text-[12.5px] leading-[1.65]">
        <code>{highlight(current.code)}</code>
      </pre>
      {footer}
    </div>
  );
}

export function Code({ children, className }: { children: string; className?: string }) {
  return (
    <pre
      className={cx(
        'overflow-x-auto rounded-xl border border-[#2c2a27] bg-[#1f1d1a] p-4 font-mono text-[12.5px] leading-[1.65] text-[#ece9e1]',
        className,
      )}
    >
      <code>{highlight(children)}</code>
    </pre>
  );
}

export function snippetsFor(opts: {
  base: string;
  route: string;
  kind: string;
  key?: string;
  model?: string;
}): Snippet[] {
  const key = opts.key ?? 'process.env.TEMIR_AGENT_KEY';
  const pyKey = opts.key ? `"${opts.key}"` : 'os.environ["TEMIR_AGENT_KEY"]';
  const keyTs = opts.key ? `'${opts.key}'` : key;
  if (opts.kind === 'mcp') {
    return [
      {
        label: 'MCP client config',
        code: `{
  "mcpServers": {
    "${opts.route}": {
      "type": "http",
      "url": "${opts.base}/mcp/${opts.route}",
      "headers": { "Authorization": "Bearer ${opts.key ?? '<TEMIR_AGENT_KEY>'}" }
    }
  }
}`,
      },
      {
        label: 'curl',
        code: `curl ${opts.base}/mcp/${opts.route} \\
  -H "Authorization: Bearer $TEMIR_AGENT_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Accept: application/json, text/event-stream" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`,
      },
    ];
  }
  if (opts.kind === 'anthropic') {
    const model = opts.model ?? 'claude-sonnet-5-5';
    return [
      {
        label: 'TypeScript',
        code: `import Anthropic from '@anthropic-ai/sdk';

// The only change: point the SDK at Temir and use your agent key.
const client = new Anthropic({
  baseURL: '${opts.base}/p/${opts.route}',
  apiKey: ${keyTs},
});

const message = await client.messages.create({
  model: '${model}',
  max_tokens: 1024,
  messages: [{ role: 'user', content: 'Hello' }],
});`,
      },
      {
        label: 'Python',
        code: `import os
from anthropic import Anthropic

client = Anthropic(
    base_url="${opts.base}/p/${opts.route}",
    api_key=${pyKey},
)

message = client.messages.create(
    model="${model}",
    max_tokens=1024,
    messages=[{"role": "user", "content": "Hello"}],
)`,
      },
      {
        label: 'curl',
        code: `curl ${opts.base}/p/${opts.route}/v1/messages \\
  -H "x-api-key: $TEMIR_AGENT_KEY" \\
  -H "anthropic-version: 2023-06-01" \\
  -H "content-type: application/json" \\
  -d '{"model":"${model}","max_tokens":256,"messages":[{"role":"user","content":"Hello"}]}' -i`,
      },
    ];
  }
  if (opts.kind === 'http') {
    return [
      {
        label: 'curl',
        code: `# Temir adds the provider's credentials; your agent only holds a Temir key.
curl "${opts.base}/p/${opts.route}/<path>" \\
  -H "Authorization: Bearer $TEMIR_AGENT_KEY" -i`,
      },
    ];
  }
  const model = opts.model ?? 'gpt-5-mini';
  return [
    {
      label: 'TypeScript',
      code: `import OpenAI from 'openai';

// The only change: point the SDK at Temir and use your agent key.
const client = new OpenAI({
  baseURL: '${opts.base}/p/${opts.route}',
  apiKey: ${keyTs},
});

const completion = await client.chat.completions.create({
  model: '${model}',
  messages: [{ role: 'user', content: 'Hello' }],
});`,
    },
    {
      label: 'Python',
      code: `import os
from openai import OpenAI

client = OpenAI(
    base_url="${opts.base}/p/${opts.route}",
    api_key=${pyKey},
)

completion = client.chat.completions.create(
    model="${model}",
    messages=[{"role": "user", "content": "Hello"}],
)`,
    },
    {
      label: 'curl',
      code: `curl ${opts.base}/p/${opts.route}/chat/completions \\
  -H "Authorization: Bearer $TEMIR_AGENT_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"${model}","messages":[{"role":"user","content":"Hello"}]}' -i
# Look for: temir-receipt-id, temir-cost-usd, temir-budget-remaining-usd`,
    },
  ];
}
