import { forwardRef, Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';

import { ContainerRegistryService } from './container-registry.service';
import { DispatchRouterService } from './dispatch-router.service';
import { HostControllerInternalController } from './host-controller.internal.controller';
import { HostControllerService } from './host-controller.service';
import { K8sClientService } from './k8s-client.service';
import { MetricsModule } from '../metrics/metrics.module';
import { ReceiptModule } from '../receipt/receipt.module';
import { RunsModule } from '../runs/runs.module';
import { UploadsModule } from '../uploads/uploads.module';
import { HostJobsRepository } from './repositories/host-jobs.repository';

@Module({
  imports: [
    EventEmitterModule.forRoot(),
    forwardRef(() => RunsModule),
    forwardRef(() => ReceiptModule),
    MetricsModule,
    UploadsModule,
  ],
  controllers: [HostControllerInternalController],
  providers: [
    K8sClientService,
    ContainerRegistryService,
    HostControllerService,
    DispatchRouterService,
    HostJobsRepository,
  ],
  exports: [
    K8sClientService,
    ContainerRegistryService,
    HostControllerService,
    DispatchRouterService,
    HostJobsRepository,
  ],
})
export class HostControllerModule {}
