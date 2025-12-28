import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { InstallModule } from '../install/install.module';
import { RunsModule } from '../runs/runs.module';
import { TenantModule } from '../tenant';
import { IntegrationKeyGuard } from './integration-key.guard';
import { IntegrationKeysController } from './integration-keys.controller';
import { IntegrationKeysRepository } from './integration-keys.repository';
import { IntegrationKeysService } from './integration-keys.service';
import { McpController } from './mcp.controller';

@Module({
  imports: [AuthModule, TenantModule, RunsModule, InstallModule],
  controllers: [IntegrationKeysController, McpController],
  providers: [IntegrationKeysService, IntegrationKeysRepository, IntegrationKeyGuard],
  exports: [IntegrationKeysService, IntegrationKeysRepository, IntegrationKeyGuard],
})
export class IntegrationKeysModule {}
