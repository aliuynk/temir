import { Transform } from 'class-transformer';
import {
    IsBoolean,
    IsEmail,
    IsEnum,
    IsInt,
    IsOptional,
    IsString,
    IsUrl,
    MaxLength,
    Min,
} from 'class-validator';

// ─────────────────────────────────────────────────────────────────────────────
// Checkout DTOs
// ─────────────────────────────────────────────────────────────────────────────

export class CreateRunCheckoutDto {
  @IsString()
  @MaxLength(64)
  @Transform(({ value, obj }) => value ?? obj.run_id)
  runId!: string;

  @IsUrl()
  @Transform(({ value, obj }) => value ?? obj.success_url)
  successUrl!: string;

  @IsUrl()
  @Transform(({ value, obj }) => value ?? obj.cancel_url)
  cancelUrl!: string;
}

export class CreateSubscriptionCheckoutDto {
  @IsString()
  @MaxLength(64)
  @Transform(({ value, obj }) => value ?? obj.price_id)
  priceId!: string;

  @IsUrl()
  @Transform(({ value, obj }) => value ?? obj.success_url)
  successUrl!: string;

  @IsUrl()
  @Transform(({ value, obj }) => value ?? obj.cancel_url)
  cancelUrl!: string;
}

export class CreateCheckoutDto {
  @IsEnum(['payment', 'subscription', 'setup'])
  mode!: 'payment' | 'subscription' | 'setup';

  @IsUrl()
  @Transform(({ value, obj }) => value ?? obj.success_url)
  successUrl!: string;

  @IsUrl()
  @Transform(({ value, obj }) => value ?? obj.cancel_url)
  cancelUrl!: string;

  @IsOptional()
  @IsString()
  @Transform(({ value, obj }) => value ?? obj.price_id)
  priceId?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Transform(({ value, obj }) => value ?? obj.amount_minor)
  amountMinor?: number;

  @IsOptional()
  @IsString()
  @Transform(({ value, obj }) => value ?? obj.run_id)
  runId?: string;

  @IsOptional()
  @IsString()
  @Transform(({ value, obj }) => value ?? obj.install_id)
  installId?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Payment Intent DTOs
// ─────────────────────────────────────────────────────────────────────────────

export class CreatePaymentIntentDto {
  @IsString()
  @MaxLength(64)
  @Transform(({ value, obj }) => value ?? obj.run_id)
  runId!: string;
}

export class ConfirmPaymentIntentDto {
  @IsOptional()
  @IsString()
  @Transform(({ value, obj }) => value ?? obj.payment_method_id)
  paymentMethodId?: string;

  @IsOptional()
  @IsUrl()
  @Transform(({ value, obj }) => value ?? obj.return_url)
  returnUrl?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Subscription DTOs
// ─────────────────────────────────────────────────────────────────────────────

export class CreateSubscriptionDto {
  @IsString()
  @MaxLength(64)
  @Transform(({ value, obj }) => value ?? obj.price_id)
  priceId!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Transform(({ value, obj }) => value ?? obj.trial_days)
  trialDays?: number;
}

export class CancelSubscriptionDto {
  @IsOptional()
  @IsBoolean()
  @Transform(({ value, obj }) => value ?? obj.cancel_at_period_end)
  cancelAtPeriodEnd?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Connect DTOs
// ─────────────────────────────────────────────────────────────────────────────

export class CreateConnectedAccountDto {
  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  country?: string;

  @IsOptional()
  @IsEnum(['individual', 'company'])
  @Transform(({ value, obj }) => value ?? obj.business_type)
  businessType?: 'individual' | 'company';
}

export class GetOnboardingLinkDto {
  @IsUrl()
  @Transform(({ value, obj }) => value ?? obj.refresh_url)
  refreshUrl!: string;

  @IsUrl()
  @Transform(({ value, obj }) => value ?? obj.return_url)
  returnUrl!: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Refund DTOs
// ─────────────────────────────────────────────────────────────────────────────

export class RefundRunDto {
  @IsString()
  @MaxLength(64)
  @Transform(({ value, obj }) => value ?? obj.run_id)
  runId!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Transform(({ value, obj }) => value ?? obj.amount_minor)
  amountMinor?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Response DTOs
// ─────────────────────────────────────────────────────────────────────────────

export interface CheckoutSessionResponse {
  sessionId: string;
  url: string;
  expiresAt: string;
}

export interface PaymentIntentResponse {
  paymentIntentId: string;
  clientSecret: string | null;
  status: string;
  amountMinor: number;
  currency: string;
}

export interface SubscriptionResponse {
  subscriptionId: string;
  status: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  creditsRemaining: number;
}

export interface ConnectedAccountResponse {
  accountId: string;
  onboardingComplete: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  requirementsCurrentlyDue: string[];
}

export interface OnboardingLinkResponse {
  url: string;
  expiresAt: string;
}

export interface PublisherBalanceResponse {
  availableBalanceMinor: number;
  pendingBalanceMinor: number;
  lifetimeEarningsMinor: number;
  lifetimePayoutsMinor: number;
  currency: string;
}

export interface RefundResponse {
  refundId: string;
  status: string;
}

export interface PublishableKeyResponse {
  publishableKey: string;
}









