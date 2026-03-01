import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { RunsModule } from '../runs/runs.module';
import { TenantModule } from '../tenant';
import {
  InteractionsController,
  PendingInteractionsController,
} from './interactions.controller';
import { InteractionsService } from './interactions.service';
import { FeedbackController, MemoryController } from './memory.controller';
import { MemoryService } from './memory.service';
import { InteractionsRepository } from './repositories/interactions.repository';
import { MemoryRepository } from './repositories/memory.repository';
import { RunGroupsController } from './run-groups.controller';

@Module({
  imports: [RunsModule, AuthModule, TenantModule],
  controllers: [
    InteractionsController,
    PendingInteractionsController,
    MemoryController,
    FeedbackController,
    RunGroupsController,
  ],
  providers: [
    InteractionsService,
    MemoryService,
    InteractionsRepository,
    MemoryRepository,
  ],
  exports: [InteractionsService, MemoryService],
})
export class AgentEvolutionModule {}
