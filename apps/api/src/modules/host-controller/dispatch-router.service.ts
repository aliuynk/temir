import { Injectable, Logger, BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DispatchTarget, ExecutionLevel, HelperManifest, HostProfile } from '@temir/schemas';
import { RESOURCE_PROFILES } from '@temir/schemas';

import { HostControllerService } from './host-controller.service';
import { HelpersRepository } from '../runs/repositories/helpers.repository';

/**
 * Input for routing a run to the appropriate execution target.
 */
export interface RouteInput {
  /** Helper ID */
  helperId: string;
  /** Helper version */
  helperVersion: string;
  /** Run ID */
  runId: string;
  /** Tenant ID (buyer) */
  tenantId: string;
  /** Run surface */
  surface: string;
  /** Override execution level (optional) */
  executionLevelOverride?: ExecutionLevel;
}

/**
 * Resolved dispatch target with metadata.
 */
export interface ResolvedDispatchTarget {
  /** Dispatch target configuration */
  target: DispatchTarget;
  /** Execution level */
  executionLevel: ExecutionLevel;
  /** Builder tenant ID (for hosting credits) */
  builderTenantId: string;
  /** Resource profile (for L2/L3) */
  profile?: HostProfile;
  /** Estimated platform cost (for L2/L3) */
  estimatedCostMinor?: number;
  /** Timeout in milliseconds */
  timeoutMs: number;
}

/**
 * DispatchRouterService determines how to execute a run based on
 * the helper manifest's host_requirements configuration.
 *
 * Supports three execution levels:
 * - L1: External webhook (n8n, OpenAI, etc.)
 * - L2: Native container execution on platform K8s
 * - L3: Trusted container with attestation
 */
@Injectable()
export class DispatchRouterService {
  private readonly logger = new Logger(DispatchRouterService.name);

  // Default webhook URL for legacy L1 helpers without explicit config
  private readonly defaultWebhookUrl: string;
  private readonly defaultHmacSecret: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly helpersRepo: HelpersRepository,
    private readonly hostController: HostControllerService,
  ) {
    this.defaultWebhookUrl = this.configService.get('N8N_WEBHOOK_URL') ?? '';
    this.defaultHmacSecret = this.configService.get('N8N_HMAC_SECRET') ?? '';
  }

  /**
   * Route a run to the appropriate execution target.
   */
  async route(input: RouteInput): Promise<ResolvedDispatchTarget> {
    const { helperId, helperVersion, runId } = input;

    this.logger.debug({
      msg: 'Routing run to dispatch target',
      helperId,
      helperVersion,
      runId,
    });

    // Get helper manifest
    const helperData = await this.helpersRepo.findVersionOrThrow(helperId, helperVersion);

    const manifest = helperData.manifest as HelperManifest;
    const hostRequirements = manifest.host_requirements ?? { level: 'L1' };
    const executionLevel =
      input.executionLevelOverride ?? (hostRequirements.level as ExecutionLevel);

    // Resolve builder tenant ID from DB (authoritative). Manifest owner_account_id is a payout/account identifier.
    // Hosting credits and platform-hosted execution must be charged to a tenant.
    const ownerTenantId = await this.helpersRepo.findOwnerTenantId(helperId);
    const builderTenantId = ownerTenantId ?? manifest.owner_account_id;

    switch (executionLevel) {
      case 'L1':
        return this.routeToWebhook(manifest, builderTenantId);

      case 'L2':
        if (!ownerTenantId) {
          throw new NotFoundException(
            `Helper ${helperId} has no owner_tenant_id; cannot execute as L2 (platform-hosted).`,
          );
        }
        return this.routeToNativeContainer(manifest, builderTenantId);

      case 'L3':
        if (!ownerTenantId) {
          throw new NotFoundException(
            `Helper ${helperId} has no owner_tenant_id; cannot execute as L3 (platform-hosted).`,
          );
        }
        return this.routeToTrustedContainer(manifest, builderTenantId);

      default:
        throw new BadRequestException(`Unsupported execution level: ${executionLevel}`);
    }
  }

  /**
   * Route to external webhook (L1 execution).
   */
  private async routeToWebhook(
    manifest: HelperManifest,
    builderTenantId: string,
  ): Promise<ResolvedDispatchTarget> {
    const webhook = manifest.host_requirements?.webhook;

    // Use explicit webhook config if available
    if (webhook?.url) {
      return {
        target: {
          type: 'external_webhook',
          url: webhook.url,
          hmacSecret: webhook.hmac_secret_ref, // Would resolve from Vault in production
          timeoutMs: webhook.timeout_ms ?? 30000,
          headers: webhook.headers,
        },
        executionLevel: 'L1',
        builderTenantId,
        timeoutMs: webhook.timeout_ms ?? 30000,
      };
    }

    // Fall back to default webhook (n8n)
    if (!this.defaultWebhookUrl) {
      throw new BadRequestException(
        'No webhook URL configured for L1 helper. Set webhook config in manifest or N8N_WEBHOOK_URL env.',
      );
    }

    return {
      target: {
        type: 'external_webhook',
        url: this.defaultWebhookUrl,
        hmacSecret: this.defaultHmacSecret,
        timeoutMs: 30000,
      },
      executionLevel: 'L1',
      builderTenantId,
      timeoutMs: 30000,
    };
  }

  /**
   * Route to native container execution (L2).
   */
  private async routeToNativeContainer(
    manifest: HelperManifest,
    builderTenantId: string,
  ): Promise<ResolvedDispatchTarget> {
    const container = manifest.host_requirements?.container;
    const profile = manifest.host_requirements?.profile ?? 'container_small';

    if (!container?.image) {
      throw new BadRequestException(
        `L2 helper ${manifest.name} requires container.image in host_requirements`,
      );
    }

    const resourceConfig = RESOURCE_PROFILES[profile];
    if (!resourceConfig) {
      throw new BadRequestException(`Invalid resource profile: ${profile}`);
    }

    const timeoutMs = resourceConfig.timeoutSeconds * 1000;
    const estimatedCostMinor = this.hostController.estimatePlatformCost(profile, timeoutMs);

    return {
      target: {
        type: 'native_container',
        image: container.image,
        profile,
        pullPolicy: container.pull_policy ?? 'IfNotPresent',
        entrypoint: container.entrypoint,
        command: container.command,
        env: container.env,
        secrets: container.secrets,
      },
      executionLevel: 'L2',
      builderTenantId,
      profile,
      estimatedCostMinor,
      timeoutMs,
    };
  }

  /**
   * Route to trusted container execution (L3).
   * For now, falls back to L2 with attestation metadata.
   */
  private async routeToTrustedContainer(
    manifest: HelperManifest,
    builderTenantId: string,
  ): Promise<ResolvedDispatchTarget> {
    // L3 requires explicit container config
    const container = manifest.host_requirements?.container;
    const profile = manifest.host_requirements?.profile ?? 'container_medium';

    if (!container?.image) {
      throw new BadRequestException(
        `L3 helper ${manifest.name} requires container.image in host_requirements`,
      );
    }

    const resourceConfig = RESOURCE_PROFILES[profile];
    if (!resourceConfig) {
      throw new BadRequestException(`Invalid resource profile: ${profile}`);
    }

    // Check for BYOH host preference
    const runtime = manifest.host_requirements?.runtime;
    if (runtime) {
      // Route to BYOH host
      // In production, would query Host Registry for available hosts
      this.logger.warn({
        msg: 'BYOH routing not yet implemented, falling back to platform execution',
        runtime,
      });
    }

    const timeoutMs = resourceConfig.timeoutSeconds * 1000;
    const estimatedCostMinor = this.hostController.estimatePlatformCost(profile, timeoutMs);

    // For now, route to L2 with attestation flag
    return {
      target: {
        type: 'native_container',
        image: container.image,
        profile,
        pullPolicy: container.pull_policy ?? 'IfNotPresent',
        entrypoint: container.entrypoint,
        command: container.command,
        env: {
          ...container.env,
          TEMIR_ATTESTATION_REQUIRED: 'true',
        },
        secrets: container.secrets,
      },
      executionLevel: 'L3',
      builderTenantId,
      profile,
      estimatedCostMinor,
      timeoutMs,
    };
  }

  /**
   * Validate that a manifest supports a given execution level.
   */
  validateExecutionLevel(manifest: HelperManifest, level: ExecutionLevel): boolean {
    const hostRequirements = manifest.host_requirements ?? { level: 'L1' };

    switch (level) {
      case 'L1':
        // L1 requires webhook config or falls back to default
        return !!hostRequirements.webhook?.url || !!this.defaultWebhookUrl;

      case 'L2':
      case 'L3':
        // L2/L3 require container config
        return !!hostRequirements.container?.image;

      default:
        return false;
    }
  }

  /**
   * Get supported execution levels for a helper.
   */
  getSupportedLevels(manifest: HelperManifest): ExecutionLevel[] {
    const levels: ExecutionLevel[] = [];

    if (this.validateExecutionLevel(manifest, 'L1')) levels.push('L1');
    if (this.validateExecutionLevel(manifest, 'L2')) levels.push('L2');
    if (this.validateExecutionLevel(manifest, 'L3')) levels.push('L3');

    return levels;
  }
}
