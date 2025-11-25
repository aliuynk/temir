import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  UseGuards,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { TenantGuard, TenantId, RequiresTenantAction } from '../tenant';

import { SlackService } from './slack.service';
import { SlackInstallationsRepository } from './repositories/slack-installations.repository';
import { SlackHelperInstallsRepository } from './repositories/slack-helper-installs.repository';

class ConfigureHelperDto {
  @IsString()
  @MaxLength(64)
  helperId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  slashCommand?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  defaultChannelId?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

class UpdateHelperDto {
  @IsOptional()
  @IsString()
  @MaxLength(32)
  slashCommand?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  defaultChannelId?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

/**
 * Management controller for Slack integration configuration.
 *
 * Protected by ClerkAuthGuard and TenantGuard.
 * Allows tenants to:
 * - View their Slack installations
 * - Configure helpers for Slack
 * - Manage slash commands and defaults
 */
@Controller('v1/slack')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class SlackManagementController {
  private readonly logger = new Logger(SlackManagementController.name);

  constructor(
    private readonly slackService: SlackService,
    private readonly installations: SlackInstallationsRepository,
    private readonly helperInstalls: SlackHelperInstallsRepository,
  ) {}

  /**
   * List all Slack installations for the tenant.
   */
  @Get('installations')
  async listInstallations(@TenantId() tenantId: string) {
    const installations = await this.slackService.listInstallations(tenantId);

    return {
      installations: installations.map((inst) => ({
        slackInstallationId: inst.slackInstallationId,
        teamId: inst.teamId,
        teamName: inst.teamName,
        appId: inst.appId,
        scopes: inst.scopes,
        isActive: inst.isActive,
        createdAt: inst.createdAt.toISOString(),
      })),
    };
  }

  /**
   * Get a specific Slack installation with its configured helpers.
   */
  @Get('installations/:slackInstallationId')
  async getInstallation(
    @TenantId() tenantId: string,
    @Param('slackInstallationId') slackInstallationId: string,
  ) {
    const installation = await this.installations.findById(slackInstallationId);

    if (!installation || installation.tenant_id !== tenantId) {
      throw new NotFoundException(`Installation ${slackInstallationId} not found`);
    }

    const helpers = await this.slackService.listHelpers(slackInstallationId);

    return {
      installation: {
        slackInstallationId: installation.slack_installation_id,
        teamId: installation.team_id,
        teamName: installation.team_name,
        appId: installation.app_id,
        scopes: installation.scopes,
        isActive: installation.is_active,
        createdAt: new Date(installation.created_at).toISOString(),
      },
      helpers: helpers.map((h) => ({
        slackHelperInstallId: h.slackHelperInstallId,
        helperId: h.helperId,
        slashCommand: h.slashCommand,
        defaultChannelId: h.defaultChannelId,
        isDefault: h.isDefault,
        isActive: h.isActive,
      })),
    };
  }

  /**
   * Configure a helper for a Slack installation.
   */
  @Post('installations/:slackInstallationId/helpers')
  @RequiresTenantAction('manage_integrations')
  async configureHelper(
    @TenantId() tenantId: string,
    @Param('slackInstallationId') slackInstallationId: string,
    @Body() dto: ConfigureHelperDto,
  ) {
    const installation = await this.installations.findById(slackInstallationId);

    if (!installation || installation.tenant_id !== tenantId) {
      throw new NotFoundException(`Installation ${slackInstallationId} not found`);
    }

    const helperInstall = await this.slackService.configureHelper(
      slackInstallationId,
      dto.helperId,
      {
        slashCommand: dto.slashCommand,
        defaultChannelId: dto.defaultChannelId,
        isDefault: dto.isDefault,
      },
    );

    this.logger.log(
      `Configured helper ${dto.helperId} for Slack installation ${slackInstallationId}`,
    );

    return {
      slackHelperInstallId: helperInstall.slackHelperInstallId,
      helperId: helperInstall.helperId,
      slashCommand: helperInstall.slashCommand,
      defaultChannelId: helperInstall.defaultChannelId,
      isDefault: helperInstall.isDefault,
    };
  }

  /**
   * Update a helper configuration.
   */
  @Put('installations/:slackInstallationId/helpers/:slackHelperInstallId')
  @RequiresTenantAction('manage_integrations')
  async updateHelper(
    @TenantId() tenantId: string,
    @Param('slackInstallationId') slackInstallationId: string,
    @Param('slackHelperInstallId') slackHelperInstallId: string,
    @Body() dto: UpdateHelperDto,
  ) {
    const installation = await this.installations.findById(slackInstallationId);

    if (!installation || installation.tenant_id !== tenantId) {
      throw new NotFoundException(`Installation ${slackInstallationId} not found`);
    }

    const helperInstall = await this.helperInstalls.findById(slackHelperInstallId);

    if (!helperInstall || helperInstall.slack_installation_id !== slackInstallationId) {
      throw new NotFoundException(`Helper install ${slackHelperInstallId} not found`);
    }

    const updated = await this.helperInstalls.update(slackHelperInstallId, {
      slash_command: dto.slashCommand ?? helperInstall.slash_command,
      default_channel_id: dto.defaultChannelId ?? helperInstall.default_channel_id,
      is_default: dto.isDefault ?? helperInstall.is_default,
    });

    return {
      slackHelperInstallId: updated!.slack_helper_install_id,
      helperId: updated!.helper_id,
      slashCommand: updated!.slash_command,
      defaultChannelId: updated!.default_channel_id,
      isDefault: updated!.is_default,
    };
  }

  /**
   * Remove a helper from a Slack installation.
   */
  @Delete('installations/:slackInstallationId/helpers/:slackHelperInstallId')
  @RequiresTenantAction('manage_integrations')
  async removeHelper(
    @TenantId() tenantId: string,
    @Param('slackInstallationId') slackInstallationId: string,
    @Param('slackHelperInstallId') slackHelperInstallId: string,
  ) {
    const installation = await this.installations.findById(slackInstallationId);

    if (!installation || installation.tenant_id !== tenantId) {
      throw new NotFoundException(`Installation ${slackInstallationId} not found`);
    }

    const helperInstall = await this.helperInstalls.findById(slackHelperInstallId);

    if (!helperInstall || helperInstall.slack_installation_id !== slackInstallationId) {
      throw new NotFoundException(`Helper install ${slackHelperInstallId} not found`);
    }

    await this.helperInstalls.deactivate(slackHelperInstallId);

    this.logger.log(
      `Removed helper ${helperInstall.helper_id} from Slack installation ${slackInstallationId}`,
    );

    return { success: true };
  }

  /**
   * Disconnect (deactivate) a Slack installation.
   */
  @Delete('installations/:slackInstallationId')
  @RequiresTenantAction('manage_integrations')
  async disconnectInstallation(
    @TenantId() tenantId: string,
    @Param('slackInstallationId') slackInstallationId: string,
  ) {
    const installation = await this.installations.findById(slackInstallationId);

    if (!installation || installation.tenant_id !== tenantId) {
      throw new NotFoundException(`Installation ${slackInstallationId} not found`);
    }

    await this.installations.deactivate(slackInstallationId);

    this.logger.log(
      `Disconnected Slack installation ${slackInstallationId} (team: ${installation.team_name})`,
    );

    return { success: true };
  }
}

