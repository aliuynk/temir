import { Body, Controller, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';

import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { InstallService } from './install.service';

export class CreateHostedInstallDto {
  @IsString()
  @IsNotEmpty()
  tenantId!: string;

  @IsString()
  @IsNotEmpty()
  helperId!: string;

  @IsString()
  @IsOptional()
  subdomain?: string;

  @IsNumber()
  @Min(0)
  @IsOptional()
  priceMinor?: number;

  @IsString()
  @IsOptional()
  currency?: string;
}

export class UpdateDomainDto {
  @IsString()
  @IsOptional()
  customDomain?: string;
}

@Controller('installs/hosted')
@UseGuards(ClerkAuthGuard)
export class HostedInstallController {
  constructor(private readonly svc: InstallService) {}

  @Post()
  create(@Body() body: CreateHostedInstallDto) {
    return this.svc.createHostedInstall(body);
  }

  @Patch(':id/domain')
  setDomain(@Param('id') id: string, @Body() body: UpdateDomainDto) {
    return this.svc.updateHostedDomain(id, body);
  }
}
