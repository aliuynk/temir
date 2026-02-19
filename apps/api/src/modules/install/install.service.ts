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

    // Create base install
    await this.installs.create({
      installId,
      tenantId: body.tenantId,
      helperId: body.helperId,
      surface: RunSurface.Hosted,
    });

    // Create hosted app wrapper
    const hostedApp = await this.hostedApps.create({
      hostedAppId,
      installId,
      tenantId: body.tenantId,
      helperId: body.helperId,
      subdomain: body.subdomain,
      priceMinor: body.priceMinor ?? 0,
      currency: body.currency ?? 'USD',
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
