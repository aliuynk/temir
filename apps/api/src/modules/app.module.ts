import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';

import { DatabaseModule } from '../database';
import { AuthModule } from './auth/auth.module';
import { BillingModule } from './billing/billing.module';
import { BuilderModule } from './builder';
import { CatalogModule } from './catalog/catalog.module';
import { HealthModule } from './health/health.module';
import { IdentityModule } from './identity/identity.module';
import { InstallModule } from './install/install.module';
import { IntegrationKeysModule } from './integration-keys';
import { LedgerModule } from './ledger/ledger.module';
import { correlationProps, genRequestId } from './observability/correlation';
import { PaymentsModule } from './payments/payments.module';
import { PolicyModule } from './policy/policy.module';
import { ReceiptModule } from './receipt/receipt.module';
import { RunsModule } from './runs/runs.module';
import { MetricsModule } from './metrics/metrics.module';
import { SlackModule } from './slack';
import { TenantModule } from './tenant';
import { UploadsModule } from './uploads';
import { AgentEvolutionModule } from './agent-evolution/agent-evolution.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    LoggerModule.forRoot({
      pinoHttp: {
        genReqId: genRequestId as any,
        customProps: correlationProps as any,
        transport: process.env.NODE_ENV !== 'production' ? { target: 'pino-pretty' } : undefined,
        autoLogging: false,
      },
    }),
    DatabaseModule,
    AuthModule,
    TenantModule,
    IntegrationKeysModule,
    HealthModule,
    IdentityModule,
    CatalogModule,
    InstallModule,
    PolicyModule,
    ReceiptModule,
    MetricsModule,
    LedgerModule,
    RunsModule,
    PaymentsModule,
    BillingModule,
    SlackModule,
    UploadsModule,
    BuilderModule,
    AgentEvolutionModule,
  ],
})
export class AppModule {}
