import { Module } from '@nestjs/common';
import { N8nService } from './n8n.service';
import { OpenAIService } from './openai.service';
import { RunsController } from './runs.controller';

@Module({ controllers: [RunsController], providers: [OpenAIService, N8nService] })
export class RunsModule {}


