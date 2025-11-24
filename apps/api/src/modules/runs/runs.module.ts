import { Module } from '@nestjs/common';
import { InternalTokenGuard } from '../../common/guards/internal-token.guard';
import { LedgerModule } from '../ledger/ledger.module';
import { PolicyModule } from '../policy/policy.module';
import { ReceiptModule } from '../receipt/receipt.module';
import { ExternalHttpService } from './external-http.service';
import { HuggingFaceService } from './huggingface.service';
import { N8nService } from './n8n.service';
import { OpenAIService } from './openai.service';
import { HelpersRepository } from './repositories/helpers.repository';
import { InstallsRepository } from './repositories/installs.repository';
import { RunsRepository } from './repositories/runs.repository';
import { RunTokenKeysController } from './run-token.controller';
import { RunTokenService } from './run-token.service';
import { RunsController } from './runs.controller';
import { RunsInternalController } from './runs.internal.controller';
import { RunsService } from './runs.service';
import { TemporalClient } from './temporal.client';

import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [PolicyModule, ReceiptModule, LedgerModule, AuthModule],
  controllers: [RunsController, RunsInternalController, RunTokenKeysController],
  providers: [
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
    InternalTokenGuard,
  ],
})
export class RunsModule { }
