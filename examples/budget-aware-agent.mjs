// A minimal agent loop that calls an OpenAI-compatible model through Temir and
// stops cleanly when its budget runs out. No SDK needed; run with Node 22+:
//
//   TEMIR_URL=https://temir.example.com TEMIR_AGENT_KEY=tmr_... node examples/budget-aware-agent.mjs
//
const base = `${process.env.TEMIR_URL ?? 'http://127.0.0.1:8787'}/p/openai`;
const key = process.env.TEMIR_AGENT_KEY;
if (!key) throw new Error('Set TEMIR_AGENT_KEY to an agent key (tmr_...)');

for (let turn = 1; turn <= 50; turn++) {
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'gpt-5-mini',
      max_tokens: 200,
      messages: [{ role: 'user', content: `Turn ${turn}: say something short.` }],
    }),
  });

  if (res.status === 402) {
    // Temir refused the call before it reached the provider. The refusal is receipted too.
    const { error } = await res.json();
    console.log(`Stopping: ${error.message} Receipt: ${error.receipt_url}`);
    break;
  }
  if (!res.ok) throw new Error(`Call failed with ${res.status}: ${await res.text()}`);

  const body = await res.json();
  console.log(
    `turn ${turn}: cost $${res.headers.get('temir-cost-usd')}, ` +
      `left today $${res.headers.get('temir-budget-remaining-usd') ?? 'no limit'}, ` +
      `receipt ${res.headers.get('temir-receipt-url')}`,
  );
  console.log(`  ${body.choices?.[0]?.message?.content ?? ''}`);
}
