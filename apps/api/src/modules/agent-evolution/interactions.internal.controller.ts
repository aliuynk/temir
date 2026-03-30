import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

import { InternalTokenGuard } from '../../common/guards/internal-token.guard';
import { RunStatus } from '../runs/domain/run-status';
import { InteractionsService } from './interactions.service';

class CreateInteractionRequestDto {
  @IsString()
  interactionId!: string;

  @IsString()
  tenantId!: string;

  @IsString()
  interactionName!: string;

  @IsOptional()
  @IsString()
  prompt?: string | null;

  @IsOptional()
  @IsObject()
  context?: Record<string, unknown> | null;

  @IsArray()
  inputsSchema!: unknown[];

  @IsOptional()
  @IsObject()
  dynamicOptions?: Record<string, unknown[]> | null;

  @IsIn(['low', 'normal', 'high', 'critical'])
  priority!: 'low' | 'normal' | 'high' | 'critical';

  @IsBoolean()
  requiresApproval!: boolean;

  @IsInt()
  @Min(1)
  sequence!: number;

  @IsDateString()
  deadline!: string;
}

class MarkInteractionTimedOutDto {
  @IsString()
  tenantId!: string;

  @IsOptional()
  @IsIn(['running'])
  resumeStatus?: RunStatus.Running;
}

@Controller('internal/runs')
@UseGuards(InternalTokenGuard)
export class InteractionsInternalController {
  constructor(private readonly interactions: InteractionsService) {}

  @Post(':runId/interactions/request')
  async createRequest(
    @Param('runId') runId: string,
    @Body() body: CreateInteractionRequestDto,
  ) {
    const interaction = await this.interactions.createInteractionRequest({
      interactionId: body.interactionId,
      runId,
      tenantId: body.tenantId,
      interactionName: body.interactionName,
      prompt: body.prompt ?? null,
      context: body.context ?? null,
      inputsSchema: body.inputsSchema,
      dynamicOptions: body.dynamicOptions ?? null,
      priority: body.priority,
      requiresApproval: body.requiresApproval,
      sequence: body.sequence,
      deadline: new Date(body.deadline),
    });

    return {
      interactionId: interaction.interactionId,
      status: interaction.status,
    };
  }

  @Post(':runId/interactions/:interactionId/timeout')
  async markTimedOut(
    @Param('runId') runId: string,
    @Param('interactionId') interactionId: string,
    @Body() body: MarkInteractionTimedOutDto,
  ) {
    await this.interactions.markInteractionTimedOut(
      runId,
      interactionId,
      body.tenantId,
      body.resumeStatus,
    );

    return { ok: true };
  }
}
