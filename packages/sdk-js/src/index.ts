export type RunRequest = { helperId: string; version?: string; inputs: Record<string, unknown> };

export async function startRun(baseUrl: string, req: RunRequest, opts?: { token?: string }) {
  const res = await fetch(new URL('/v1/runs', baseUrl), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(opts?.token ? { authorization: `Bearer ${opts.token}` } : {}),
    },
    body: JSON.stringify(req),
  });
  if (!res.ok) throw new Error(`startRun failed: ${res.status}`);
  return res.json();
}


