import { Injectable } from '@nestjs/common';

@Injectable()
export class InstallService {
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
}

