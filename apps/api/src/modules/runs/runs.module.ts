import { Module } from '@nestjs/common';
import { PolicyModule } from '../policy/policy.module';
import { N8nService } from './n8n.service';
import { OpenAIService } from './openai.service';
import { RunsController } from './runs.controller';
import { RunsService } from './runs.service';
import { TemporalClient } from './temporal.client';

@Module({
  imports: [PolicyModule],
  controllers: [RunsController],
  providers: [OpenAIService, N8nService, RunsService, TemporalClient],
})
export class RunsModule {}


