import { Module } from '@nestjs/common';
import { InternalTokenGuard } from '../../common/guards/internal-token.guard';
import { PolicyModule } from '../policy/policy.module';
import { InstallsRepository } from './repositories/installs.repository';
import { HelpersRepository } from './repositories/helpers.repository';
import { RunsRepository } from './repositories/runs.repository';
import { N8nService } from './n8n.service';
import { OpenAIService } from './openai.service';
import { RunTokenService } from './run-token.service';
import { RunsController } from './runs.controller';
import { RunsInternalController } from './runs.internal.controller';
import { RunsService } from './runs.service';
import { TemporalClient } from './temporal.client';

@Module({
  imports: [PolicyModule],
  controllers: [RunsController, RunsInternalController],
  providers: [
    OpenAIService,
    N8nService,
    RunsService,
    TemporalClient,
    RunTokenService,
    InstallsRepository,
    HelpersRepository,
    RunsRepository,
    InternalTokenGuard,
  ],
})
export class RunsModule {}


