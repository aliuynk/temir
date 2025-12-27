import type { CreditPackage } from '@temir/api-client';

export function formatCredits(amountMinor?: number, currency: string = 'USD'): string {
  const safeAmountMinor = amountMinor ?? 0;
  const safeCurrency = (currency || 'USD').toUpperCase();

  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: safeCurrency,
  }).format(safeAmountMinor / 100);
}

export function calculateBonus(pkg: CreditPackage): number {
  const amountMinor = pkg.amountMinor ?? 0;
  const bonusPercent = pkg.bonusPercent ?? 0;

  if (amountMinor <= 0 || bonusPercent <= 0) {
    return 0;
  }

  return Math.round((amountMinor * bonusPercent) / 100);
}

export function calculateTotalCredits(pkg: CreditPackage): number {
  const amountMinor = pkg.amountMinor ?? 0;
  return amountMinor + calculateBonus(pkg);
}
