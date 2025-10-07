import { Body, Controller, Param, Patch, Post } from '@nestjs/common';
import { InstallService } from './install.service';

@Controller('installs/hosted')
export class HostedInstallController {
  constructor(private readonly svc: InstallService) {}

  @Post()
  create(@Body() body: any) {
    return this.svc.createHostedInstall(body);
  }

  @Patch(':id/domain')
  setDomain(@Param('id') id: string, @Body() body: any) {
    return this.svc.updateHostedDomain(id, body);
  }
}

