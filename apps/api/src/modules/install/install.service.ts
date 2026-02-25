import { randomUUID } from 'crypto';

import { Injectable, NotFoundException } from '@nestjs/common';

import { HostedAppsRepository } from './repositories/hosted-apps.repository';
import { RunSurface } from '../runs/dto/create-run.dto';
import { HelpersRepository } from '../runs/repositories/helpers.repository';
import { InstallsRepository } from '../runs/repositories/installs.repository';

@Injectable()
export class InstallService {
  constructor(
    private readonly hostedApps: HostedAppsRepository,
    private readonly installs: InstallsRepository,
    private readonly helpers: HelpersRepository,
  ) {}

  async createHostedInstall(body: {
    tenantId: string;
    helperId: string;
    subdomain?: string;
    priceMinor?: number;
    currency?: string;
  }) {
    // Ensure helper is installable for this tenant.
    await this.helpers.findLatestAccessible(body.helperId, body.tenantId);

    const installId = `inst_${randomUUID()}`;
    const hostedAppId = `ha_${randomUUID()}`;
    const hostedPriceMinor = body.priceMinor ?? 0;
    const hostedCurrency = body.currency ?? 'USD';
    const installPricing = this.buildInstallPricingOverride(body);

    const hostedApp = await this.installs
      .getDb()
      .transaction()
      .execute(async (tx) => {
        // Create base install (canonical run pricing is read from installs.install_pricing).
        await this.installs.create(
          {
            installId,
            tenantId: body.tenantId,
            helperId: body.helperId,
            surface: RunSurface.Hosted,
          },
          tx,
        );

        if (installPricing) {
          await this.installs.updatePricing(installId, installPricing, tx);
        }

        // Create hosted app wrapper used for routing + hosted app presentation metadata.
        return this.hostedApps.create(
          {
            hostedAppId,
            installId,
            tenantId: body.tenantId,
            helperId: body.helperId,
            subdomain: body.subdomain,
            priceMinor: hostedPriceMinor,
            currency: hostedCurrency,
          },
          tx,
        );
      });

    return {
      installId: hostedApp.install_id,
      hostedAppId: hostedApp.hosted_app_id,
      tenantId: hostedApp.tenant_id,
      helperId: hostedApp.helper_id,
      subdomain: hostedApp.subdomain,
      priceMinor: hostedApp.price_minor,
      currency: hostedApp.currency,
      published: hostedApp.published,
    };
  }

  private buildInstallPricingOverride(body: {
    priceMinor?: number;
    currency?: string;
  }): Record<string, unknown> | null {
    if (body.priceMinor === undefined && body.currency === undefined) {
      return null;
    }

    const currency = body.currency ?? 'USD';
    const priceMinor = body.priceMinor ?? 0;

    if (priceMinor <= 0) {
      return {
        mode: 'free',
        currency,
      };
    }

    return {
      mode: 'paid',
      currency,
      paid_price_minor: priceMinor,
    };
  }

  async updateHostedDomain(hostedAppId: string, body: { customDomain?: string }) {
    // TODO: Implement update logic in repository
    // For MVP we just return the echo as the repo update method is not yet built
    return { hostedAppId, customDomain: body?.customDomain ?? null };
  }

  async getHostedAppBySubdomain(subdomain: string) {
    const hosted = await this.hostedApps.findBySubdomain(subdomain);
    if (!hosted) {
      throw new NotFoundException(`Hosted app with subdomain ${subdomain} not found`);
    }
    const install = await this.installs.findById(hosted.install_id);
    const helperVersion = await this.helpers.findLatestPublished(install.helper_id);

    return {
      hostedAppId: hosted.hosted_app_id,
      subdomain: hosted.subdomain,
      installId: install.install_id,
      tenantId: install.tenant_id,
      helperId: install.helper_id,
      helperVersion: helperVersion.version,
      manifest: helperVersion.manifest,
      priceMinor: hosted.price_minor,
      currency: hosted.currency,
      theme: hosted.theme ?? null,
      published: hosted.published,
    };
  }
}
