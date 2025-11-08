import { Module } from '@nestjs/common';
import { PolicyModule } from '../policy/policy.module';
import { N8nService } from './n8n.service';
import { OpenAIService } from './openai.service';
import { RunsController } from './runs.controller';

@Module({
  imports: [PolicyModule],
  controllers: [RunsController],
  providers: [OpenAIService, N8nService],
})
export class RunsModule {}


