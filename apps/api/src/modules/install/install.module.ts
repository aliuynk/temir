import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { HelpersRepository } from '../runs/repositories/helpers.repository';
import { InstallsRepository } from '../runs/repositories/installs.repository';
import { HostedAppsController } from './hosted-apps.controller';
import { HostedInstallController } from './hosted.controller';
import { InstallService } from './install.service';
import { HostedAppsRepository } from './repositories/hosted-apps.repository';

@Module({
  imports: [AuthModule],
  controllers: [HostedInstallController, HostedAppsController],
  providers: [InstallService, HostedAppsRepository, InstallsRepository, HelpersRepository],
})
export class InstallModule {}
