import { forwardRef, Module } from '@nestjs/common';

import { HostedAppsController } from './hosted-apps.controller';
import { HostedInstallController } from './hosted.controller';
import { InstallService } from './install.service';
import { InstallsController } from './installs.controller';
import { HostedAppsRepository } from './repositories/hosted-apps.repository';
import { TenantInstallService } from './tenant-install.service';
import { AuthModule } from '../auth/auth.module';
import { HelpersRepository } from '../runs/repositories/helpers.repository';
import { InstallsRepository } from '../runs/repositories/installs.repository';
import { TenantModule } from '../tenant/tenant.module';

@Module({
  imports: [AuthModule, forwardRef(() => TenantModule)],
  controllers: [InstallsController, HostedInstallController, HostedAppsController],
  providers: [
    InstallService,
    TenantInstallService,
    HostedAppsRepository,
    InstallsRepository,
    HelpersRepository,
  ],
  exports: [InstallService, TenantInstallService, InstallsRepository],
})
export class InstallModule {}
