import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Logger,
  NotFoundException,
  Param,
  Post,
  Query,
  RawBodyRequest,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';

import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import {
  RequiresTenantAction,
  TenantContext,
  TenantGuard,
  TenantParam,
  type TenantContextPayload,
} from '../tenant';
import {
  CancelSubscriptionDto,
  CreateCheckoutDto,
  CreateConnectedAccountDto,
  CreatePaymentIntentDto,
  CreateRunCheckoutDto,
  CreateSubscriptionCheckoutDto,
  CreateSubscriptionDto,
  GetOnboardingLinkDto,
  RefundRunDto,
} from './dto/payments.dto';
import type {
  CheckoutSessionResponse,
  ConnectedAccountResponse,
  OnboardingLinkResponse,
  PaymentIntentResponse,
  PublishableKeyResponse,
  PublisherBalanceResponse,
  RefundResponse,
  SubscriptionResponse,
} from './dto/payments.dto';
import { PaymentsService } from './payments.service';
import { StripeWebhookHandler } from './stripe-webhook.handler';

/**
 * Payments Controller
 *
 * REST API for payment operations:
 *
 * Checkout & Payment Intents:
 * - POST /payments/checkout/run - Create checkout for a run
 * - POST /payments/checkout/subscription - Create subscription checkout
 * - POST /payments/checkout - Generic checkout
 * - POST /payments/intents - Create payment intent
 * - GET  /payments/intents/:id - Get payment intent
 *
 * Subscriptions:
 * - POST /payments/subscriptions - Create subscription
 * - GET  /payments/subscriptions/active - Get active subscription
 * - POST /payments/subscriptions/:id/cancel - Cancel subscription
 *
 * Connect (for builders):
 * - POST /payments/connect/accounts - Create connected account
 * - GET  /payments/connect/accounts/me - Get own connected account
 * - POST /payments/connect/accounts/me/onboarding-link - Get onboarding link
 * - GET  /payments/connect/accounts/me/dashboard-link - Get dashboard link
 * - GET  /payments/connect/accounts/me/balance - Get balance
 *
 * Webhooks:
 * - POST /payments/webhooks/stripe - Stripe webhook
 * - POST /payments/webhooks/stripe/connect - Stripe Connect webhook
 *
 * Refunds:
 * - POST /payments/refunds - Refund a run
 *
 * Config:
 * - GET /payments/config - Get publishable key
 */
@Controller('payments')
export class PaymentsController {
  private readonly logger = new Logger(PaymentsController.name);

  constructor(
    private readonly payments: PaymentsService,
    private readonly webhookHandler: StripeWebhookHandler,
  ) {}

  // ─────────────────────────────────────────────────────────────────────────────
  // Checkout & Payment Intents
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Create a checkout session for a run payment.
   */
  @Post('checkout/run')
  async createRunCheckout(
    @Body() dto: CreateRunCheckoutDto,
    @Req() req: Request,
  ): Promise<CheckoutSessionResponse> {
    const tenantId = this.getTenantId(req);

    const session = await this.payments.createRunCheckout({
      tenantId,
      runId: dto.runId,
      amountMinor: 0, // Will be determined from run
      successUrl: dto.successUrl,
      cancelUrl: dto.cancelUrl,
    });

    return {
      sessionId: session.sessionId,
      url: session.url,
      expiresAt: session.expiresAt.toISOString(),
    };
  }

  /**
   * Create a checkout session for a subscription.
   */
  @Post('checkout/subscription')
  async createSubscriptionCheckout(
    @Body() dto: CreateSubscriptionCheckoutDto,
    @Req() req: Request,
  ): Promise<CheckoutSessionResponse> {
    const tenantId = this.getTenantId(req);

    const session = await this.payments.createSubscriptionCheckout({
      tenantId,
      priceId: dto.priceId,
      successUrl: dto.successUrl,
      cancelUrl: dto.cancelUrl,
    });

    return {
      sessionId: session.sessionId,
      url: session.url,
      expiresAt: session.expiresAt.toISOString(),
    };
  }

  /**
   * Create a generic checkout session.
   */
  @Post('checkout')
  async createCheckout(
    @Body() dto: CreateCheckoutDto,
    @Req() req: Request,
  ): Promise<CheckoutSessionResponse> {
    const tenantId = this.getTenantId(req);

    const session = await this.payments.createCheckout({
      tenantId,
      mode: dto.mode,
      successUrl: dto.successUrl,
      cancelUrl: dto.cancelUrl,
      priceId: dto.priceId,
      amountMinor: dto.amountMinor,
      runId: dto.runId,
      installId: dto.installId,
    });

    return {
      sessionId: session.sessionId,
      url: session.url,
      expiresAt: session.expiresAt.toISOString(),
    };
  }

  /**
   * Create a payment intent for direct API payment flow.
   */
  @Post('intents')
  async createPaymentIntent(
    @Body() dto: CreatePaymentIntentDto,
    @Req() req: Request,
  ): Promise<PaymentIntentResponse> {
    const tenantId = this.getTenantId(req);

    const intent = await this.payments.createPaymentIntentForRun({
      tenantId,
      runId: dto.runId,
    });

    return {
      paymentIntentId: intent.paymentIntentId,
      clientSecret: (intent.stripeMetadata as any).clientSecret ?? null,
      status: intent.status,
      amountMinor: intent.amountMinor,
      currency: intent.currency,
    };
  }

  /**
   * Get a payment intent by ID.
   */
  @Get('intents/:id')
  async getPaymentIntent(@Param('id') id: string): Promise<PaymentIntentResponse> {
    const intent = await this.payments.getPaymentIntent(id);
    if (!intent) {
      throw new NotFoundException('Payment intent not found');
    }

    return {
      paymentIntentId: intent.paymentIntentId,
      clientSecret: (intent.stripeMetadata as any).clientSecret ?? null,
      status: intent.status,
      amountMinor: intent.amountMinor,
      currency: intent.currency,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Subscriptions
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Get the active subscription for the current tenant.
   */
  @Get('subscriptions/active')
  async getActiveSubscription(@Req() req: Request): Promise<SubscriptionResponse | null> {
    const tenantId = this.getTenantId(req);
    const subscription = await this.payments.getActiveSubscription(tenantId);

    if (!subscription) {
      return null;
    }

    return {
      subscriptionId: subscription.subscriptionId,
      status: subscription.status,
      currentPeriodEnd: subscription.currentPeriodEnd.toISOString(),
      cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
      creditsRemaining: subscription.creditsRemaining,
    };
  }

  /**
   * Cancel a subscription.
   */
  @Post('subscriptions/:id/cancel')
  async cancelSubscription(
    @Param('id') id: string,
    @Body() dto: CancelSubscriptionDto,
  ): Promise<SubscriptionResponse> {
    const subscription = await this.payments.cancelSubscription({
      subscriptionId: id,
      cancelAtPeriodEnd: dto.cancelAtPeriodEnd,
      reason: dto.reason,
    });

    return {
      subscriptionId: subscription.subscriptionId,
      status: subscription.status,
      currentPeriodEnd: subscription.currentPeriodEnd.toISOString(),
      cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
      creditsRemaining: subscription.creditsRemaining,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Connect (Builders)
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Create a connected account for the current user.
   */
  @Post('connect/accounts')
  async createConnectedAccount(
    @Body() dto: CreateConnectedAccountDto,
    @Req() req: Request,
  ): Promise<ConnectedAccountResponse> {
    const userId = this.getUserId(req);
    const tenantId = this.getTenantId(req);

    const account = await this.payments.createConnectedAccount({
      userId,
      tenantId,
      email: dto.email,
      country: dto.country,
      businessType: dto.businessType,
    });

    return {
      accountId: account.accountId,
      onboardingComplete: account.onboardingComplete,
      chargesEnabled: account.chargesEnabled,
      payoutsEnabled: account.payoutsEnabled,
      requirementsCurrentlyDue: account.requirementsCurrentlyDue,
    };
  }

  /**
   * Get the connected account for the current user.
   */
  @Get('connect/accounts/me')
  async getMyConnectedAccount(@Req() req: Request): Promise<ConnectedAccountResponse | null> {
    const userId = this.getUserId(req);
    const account = await this.payments.getConnectedAccount(userId);

    if (!account) {
      return null;
    }

    return {
      accountId: account.accountId,
      onboardingComplete: account.onboardingComplete,
      chargesEnabled: account.chargesEnabled,
      payoutsEnabled: account.payoutsEnabled,
      requirementsCurrentlyDue: account.requirementsCurrentlyDue,
    };
  }

  /**
   * Get an onboarding link for the current user's connected account.
   */
  @Post('connect/accounts/me/onboarding-link')
  async getOnboardingLink(
    @Body() dto: GetOnboardingLinkDto,
    @Req() req: Request,
  ): Promise<OnboardingLinkResponse> {
    const userId = this.getUserId(req);
    const account = await this.payments.getConnectedAccount(userId);

    if (!account) {
      throw new NotFoundException('Connected account not found');
    }

    const link = await this.payments.getOnboardingLink({
      accountId: account.accountId,
      refreshUrl: dto.refreshUrl,
      returnUrl: dto.returnUrl,
    });

    return {
      url: link.url,
      expiresAt: link.expiresAt.toISOString(),
    };
  }

  /**
   * Get the Express Dashboard link for the current user.
   */
  @Get('connect/accounts/me/dashboard-link')
  async getDashboardLink(@Req() req: Request): Promise<{ url: string }> {
    const userId = this.getUserId(req);
    const account = await this.payments.getConnectedAccount(userId);

    if (!account) {
      throw new NotFoundException('Connected account not found');
    }

    if (!account.onboardingComplete) {
      throw new BadRequestException('Account onboarding is not complete');
    }

    const url = await this.payments.getExpressDashboardLink(account.accountId);

    return { url };
  }

  /**
   * Get the balance for the current user's connected account.
   */
  @Get('connect/accounts/me/balance')
  async getMyBalance(@Req() req: Request): Promise<PublisherBalanceResponse | null> {
    const userId = this.getUserId(req);
    const balance = await this.payments.getPublisherBalance(userId);

    if (!balance) {
      return null;
    }

    return {
      availableBalanceMinor: balance.availableBalanceMinor,
      pendingBalanceMinor: balance.pendingBalanceMinor,
      lifetimeEarningsMinor: balance.lifetimeEarningsMinor,
      lifetimePayoutsMinor: balance.lifetimePayoutsMinor,
      currency: balance.currency,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Webhooks
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Handle Stripe webhook events.
   *
   * Note: This endpoint uses raw body parsing for signature verification.
   */
  @Post('webhooks/stripe')
  async handleStripeWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string,
  ): Promise<{ received: boolean }> {
    if (!req.rawBody) {
      throw new BadRequestException('Missing raw body');
    }

    if (!signature) {
      throw new BadRequestException('Missing Stripe signature');
    }

    const result = await this.webhookHandler.handleWebhook(
      req.rawBody,
      signature,
      false,
    );

    return { received: result.received };
  }

  /**
   * Handle Stripe Connect webhook events.
   */
  @Post('webhooks/stripe/connect')
  async handleStripeConnectWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string,
  ): Promise<{ received: boolean }> {
    if (!req.rawBody) {
      throw new BadRequestException('Missing raw body');
    }

    if (!signature) {
      throw new BadRequestException('Missing Stripe signature');
    }

    const result = await this.webhookHandler.handleWebhook(
      req.rawBody,
      signature,
      true,
    );

    return { received: result.received };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Refunds
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Refund a run.
   */
  @Post('refunds')
  @HttpCode(200)
  @UseGuards(ClerkAuthGuard, TenantGuard)
  @TenantParam('tenantId')
  @RequiresTenantAction('manage_billing')
  async refundRun(
    @Body() dto: RefundRunDto,
    @Query('tenantId') _tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<RefundResponse> {
    const result = await this.payments.refundRun({
      runId: dto.runId,
      tenantId: ctx.tenantId,
      requestedByUserId: ctx.userId,
      reason: dto.reason,
      amountMinor: dto.amountMinor,
    });

    return result;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Config
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Get the Stripe publishable key for client-side integration.
   */
  @Get('config')
  getConfig(): PublishableKeyResponse {
    return {
      publishableKey: this.payments.getPublishableKey(),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Helpers
  // ─────────────────────────────────────────────────────────────────────────────

  private getTenantId(req: Request): string {
    // Extract from JWT or request context
    const tenantId = (req as any).tenantId ?? (req as any).user?.tenantId;
    if (!tenantId) {
      throw new UnauthorizedException('Missing tenant ID');
    }
    return tenantId;
  }

  private getUserId(req: Request): string {
    // Extract from JWT or request context
    const userId = (req as any).userId ?? (req as any).user?.userId ?? (req as any).user?.sub;
    if (!userId) {
      throw new UnauthorizedException('Missing user ID');
    }
    return userId;
  }
}
