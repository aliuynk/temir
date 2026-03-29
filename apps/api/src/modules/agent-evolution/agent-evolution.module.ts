import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { PolicyModule } from '../policy/policy.module';
import { RunsModule } from '../runs/runs.module';
import { TenantModule } from '../tenant';
import { AgentsController } from './agents.controller';
import { AgentsService } from './agents.service';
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
  imports: [RunsModule, AuthModule, TenantModule, PolicyModule],
  controllers: [
    AgentsController,
    InteractionsController,
    PendingInteractionsController,
    MemoryController,
    FeedbackController,
    RunGroupsController,
  ],
  providers: [
    AgentsService,
    InteractionsService,
    MemoryService,
    InteractionsRepository,
    MemoryRepository,
  ],
  exports: [AgentsService, InteractionsService, MemoryService],
})
export class AgentEvolutionModule {}
