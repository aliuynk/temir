import { Module } from '@nestjs/common';
import { HostedInstallController } from './hosted.controller';
import { InstallService } from './install.service';

@Module({ controllers: [HostedInstallController], providers: [InstallService] })
export class InstallModule {}


