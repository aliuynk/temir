import { forwardRef, Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';

import { RunsModule } from '../runs/runs.module';

import { ContainerRegistryService } from './container-registry.service';
import { DispatchRouterService } from './dispatch-router.service';
import { HostControllerInternalController } from './host-controller.internal.controller';
import { HostControllerService } from './host-controller.service';
import { K8sClientService } from './k8s-client.service';

@Module({
  imports: [EventEmitterModule.forRoot(), forwardRef(() => RunsModule)],
  controllers: [HostControllerInternalController],
  providers: [
    K8sClientService,
    ContainerRegistryService,
    HostControllerService,
    DispatchRouterService,
  ],
  exports: [
    K8sClientService,
    ContainerRegistryService,
    HostControllerService,
    DispatchRouterService,
  ],
})
export class HostControllerModule {}
