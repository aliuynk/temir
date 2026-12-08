import type { Env } from './env';
import type { Controls } from './platform';

/**
 * The sales switches (stop everything, stop one model), read from the Platform object and kept
 * for a minute in each Worker isolate. A switch reaches every call within GATE_TTL, at the cost
 * of one Platform read per isolate per minute rather than one per call. If the Platform cannot
 * be read, calls go on: the switches are a second line, and the credit checks still hold.
 */
export const GATE_TTL = 60_000;
const OPEN: Controls = { paused: null, disabled: {} };

let cached: { at: number; value: Controls } | null = null;
let pending: Promise<Controls> | null = null;

export function managedGate(env: Env): Promise<Controls> {
  if (cached && Date.now() - cached.at < GATE_TTL) return Promise.resolve(cached.value);
  pending ??= env.PLATFORM.get(env.PLATFORM.idFromName('platform'))
    .controls()
    .then((value) => {
      cached = { at: Date.now(), value };
      return value;
    })
    .catch((error: unknown) => {
      console.error(`Sales switches could not be read: ${(error as Error).message}`);
      return cached?.value ?? OPEN;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}

/** Forget the cached switches, so a change made through this isolate applies at once. */
export function resetGate(): void {
  cached = null;
}

/** Why a model cannot be sold right now, or null when it can. */
export function stopped(
  controls: Controls,
  model: string,
): { type: string; message: string } | null {
  if (controls.paused)
    return {
      type: 'temir_paused',
      message: 'Temir has paused model sales for a moment. Nothing was charged; try again later.',
    };
  if (controls.disabled[model])
    return {
      type: 'temir_model_unavailable',
      message: `Temir has stopped selling ${model} for now. Nothing was charged.`,
    };
  return null;
}
