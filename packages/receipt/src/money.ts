/** Format integer micro-dollars. Small amounts keep enough digits to stay meaningful. */
export function formatUsd(micros: number, options: { precise?: boolean } = {}): string {
  const usd = micros / 1_000_000;
  const abs = Math.abs(usd);
  let digits = 2;
  if (options.precise || (abs > 0 && abs < 0.01)) digits = abs < 0.0001 ? 6 : 4;
  return `${usd < 0 ? '-' : ''}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}
