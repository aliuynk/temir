import { Controller, Get, Param } from '@nestjs/common';

import { InstallService } from './install.service';

@Controller('hosted-apps')
export class HostedAppsController {
  constructor(private readonly svc: InstallService) {}

  @Get(':subdomain')
  getBySubdomain(@Param('subdomain') subdomain: string) {
    return this.svc.getHostedAppBySubdomain(subdomain);
  }
}
