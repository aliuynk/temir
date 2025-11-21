import { Injectable } from '@nestjs/common';
import { HelpersRepository } from '../runs/repositories/helpers.repository';
import { InstallsRepository } from '../runs/repositories/installs.repository';
import { HostedAppsRepository } from './repositories/hosted-apps.repository';

@Injectable()
export class InstallService {
  constructor(
    private readonly hostedApps: HostedAppsRepository,
    private readonly installs: InstallsRepository,
    private readonly helpers: HelpersRepository,
  ) {}

  createHostedInstall(body: any) {
    const installId = `inst_${Math.random().toString(36).slice(2, 10)}`;
    const hostedAppId = `ha_${Math.random().toString(36).slice(2, 10)}`;
    return {
      installId,
      hostedAppId,
      tenantId: body?.tenantId,
      helperId: body?.helperId,
      subdomain: body?.subdomain,
      priceMinor: body?.priceMinor ?? 0,
      currency: body?.currency ?? 'USD',
      published: false,
    };
  }

  updateHostedDomain(id: string, body: any) {
    return { installId: id, customDomain: body?.customDomain ?? null };
  }

  async getHostedAppBySubdomain(subdomain: string) {
    const hosted = await this.hostedApps.findBySubdomain(subdomain);
    const install = await this.installs.findById(hosted.install_id);
    const helperVersion = await this.helpers.findLatest(install.helper_id);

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
