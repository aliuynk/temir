import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { HostJobSpecSchema } from '@temir/schemas';

import { HostControllerService } from './host-controller.service';
import { InternalTokenGuard } from '../../common/guards/internal-token.guard';

@Controller('internal/host/jobs')
@UseGuards(InternalTokenGuard)
export class HostControllerInternalController {
  constructor(private readonly hostController: HostControllerService) {}

  @Post()
  async createJob(@Body() body: unknown) {
    const parsedSpec = HostJobSpecSchema.safeParse((body as { spec?: unknown })?.spec ?? body);
    if (!parsedSpec.success) {
      throw new BadRequestException({
        code: 'INVALID_HOST_JOB_SPEC',
        message: 'Invalid host job spec',
        issues: parsedSpec.error.issues,
      });
    }

    const requestBody = body as { waitForCompletion?: boolean; callbackUrl?: string };

    return this.hostController.createJob({
      spec: parsedSpec.data,
      waitForCompletion: requestBody.waitForCompletion,
      callbackUrl: requestBody.callbackUrl,
    });
  }

  @Get(':jobId')
  async getJobStatus(@Param('jobId') jobId: string) {
    return this.hostController.getJobStatus(jobId);
  }

  @Delete(':jobId')
  async cancelJob(@Param('jobId') jobId: string) {
    await this.hostController.cancelJob(jobId);
    return { ok: true };
  }

  @Post(':jobId/complete')
  async reportCompletion(
    @Param('jobId') jobId: string,
    @Body()
    body: {
      success: boolean;
      outputs?: Record<string, unknown>;
      error?: { reason: string; message: string; exitCode?: number };
      resourceUsage?: {
        cpuSecondsUsed: number;
        memoryMbSecondsUsed: number;
        gpuSecondsUsed?: number;
        storageBytesRead?: number;
        storageBytesWritten?: number;
        networkBytesSent?: number;
        networkBytesReceived?: number;
      };
    },
  ) {
    return this.hostController.reportCompletion(jobId, body);
  }
}
