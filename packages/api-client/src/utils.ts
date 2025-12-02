import { type ConnectedAccountStatus } from './generated/model';

export function formatEarnings(amountMinor: number, currency: string): string {
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: currency.toUpperCase(),
    }).format(amountMinor / 100);
}

export function formatCurrency(amountMinor: number, currency: string): string {
    return formatEarnings(amountMinor, currency);
}

export type OnboardingStatus =
  | 'none'
  | 'incomplete'
  | 'pending'
  | 'complete'
  | 'restricted'
  | 'not_started'
  | 'pending_verification';

export function getBuilderOnboardingStatus(account: ConnectedAccountStatus): OnboardingStatus {
    if (!account.hasAccount) return 'not_started';
    if (account.onboardingComplete && account.chargesEnabled && account.payoutsEnabled) return 'complete';
    if (account.requirementsCurrentlyDue && account.requirementsCurrentlyDue.length > 0) return 'incomplete';
    if (account.detailsSubmitted && !account.payoutsEnabled) return 'pending_verification';
    if (!account.payoutsEnabled) return 'restricted';
    return 'incomplete';
}
