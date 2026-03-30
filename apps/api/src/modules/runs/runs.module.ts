import { forwardRef, Module } from '@nestjs/common';

import { InternalTokenGuard } from '../../common/guards/internal-token.guard';
import { AuthModule } from '../auth/auth.module';
import { HostControllerModule } from '../host-controller/host-controller.module';
import { LedgerModule } from '../ledger/ledger.module';
import { MetricsModule } from '../metrics/metrics.module';
import { PolicyModule } from '../policy/policy.module';
import { ReceiptModule } from '../receipt/receipt.module';
import { TenantModule } from '../tenant';
import { EventBusModule, RUN_EVENT_BUS } from './event-bus';
import { ExternalHttpService } from './external-http.service';
import { HuggingFaceService } from './huggingface.service';
import { N8nService } from './n8n.service';
import { OpenAIService } from './openai.service';
import { HelpersRepository } from './repositories/helpers.repository';
import { InstallsRepository } from './repositories/installs.repository';
import { RunsRepository } from './repositories/runs.repository';
import { CostTrackerService } from './cost-tracker.service';
import { RunEventsEmitter } from './run-events.emitter';
import { RunTokenKeysController } from './run-token.controller';
import { RunTokenService } from './run-token.service';
import { RunsSseController } from './runs-sse.controller';
import { RunsController } from './runs.controller';
import { RunsInternalController } from './runs.internal.controller';
import { RunsService } from './runs.service';
import { StatsController } from './stats.controller';
import { TemporalClient } from './temporal.client';

@Module({
  imports: [
    PolicyModule,
    ReceiptModule,
    LedgerModule,
    MetricsModule,
    AuthModule,
    TenantModule,
    forwardRef(() => HostControllerModule),
  ],
  controllers: [
    RunsController,
    RunsInternalController,
    RunsSseController,
    RunTokenKeysController,
    StatsController,
  ],
  providers: [
    // Event bus provider - auto-selects memory or Redis based on config
    ...EventBusModule.providers,
    OpenAIService,
    ExternalHttpService,
    HuggingFaceService,
    N8nService,
    RunsService,
    TemporalClient,
    RunTokenService,
    InstallsRepository,
    HelpersRepository,
    RunsRepository,
    RunEventsEmitter,
    CostTrackerService,
    InternalTokenGuard,
  ],
  exports: [
    RunsRepository,
    HelpersRepository,
    RunsService,
    RunTokenService,
    TemporalClient,
    RunEventsEmitter,
    CostTrackerService,
    InstallsRepository,
    RUN_EVENT_BUS,
  ],
})
export class RunsModule {}
