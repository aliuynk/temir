import { randomUUID } from 'node:crypto';

import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Headers,
  Param,
  Post,
  Put,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import {
  Allow,
  IsArray,
  IsBoolean,
  IsDefined,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

import type { MemoryScope } from '../../database';
import { RunTokenService, type VerifiedRunToken } from '../runs/run-token.service';
import { RunStatus } from '../runs/domain/run-status';
import { RunsService } from '../runs/runs.service';
import { InteractionsService } from './interactions.service';
import { MemoryService } from './memory.service';

class RuntimeInteractionRequestDto {
  @IsString()
  interactionName!: string;

  @IsOptional()
  @IsString()
  prompt?: string;

  @IsOptional()
  @IsObject()
  context?: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  inputsSchema?: unknown[];

  @IsOptional()
  @IsObject()
  dynamicOptions?: Record<string, unknown[]>;

  @IsOptional()
  @IsString()
  priority?: 'low' | 'normal' | 'high' | 'critical';

  @IsOptional()
  @IsBoolean()
  requiresApproval?: boolean;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(86400)
  timeoutSeconds?: number;
}

class RuntimeInteractionTimeoutDto {
  @IsOptional()
  @IsString()
  resumeStatus?: string;
}

class RuntimeDelegationRequestDto {
  @IsString()
  targetHelperId!: string;

  @IsOptional()
  @IsString()
  targetVersion?: string;

  @IsOptional()
  @IsObject()
  inputs?: Record<string, unknown>;

  @IsOptional()
  @IsInt()
  @Min(0)
  budgetCeilingMinor?: number;

  @IsOptional()
  @IsInt()
  @Min(1000)
  timeoutMs?: number;

  @IsOptional()
  @IsBoolean()
  awaitResult?: boolean;

  @IsOptional()
  @IsString()
  instructions?: string;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

export class RuntimeMemoryUpsertDto {
  @IsString()
  namespace!: string;

  @IsString()
  key!: string;

  @IsDefined()
  @Allow()
  value!: unknown;

  @IsOptional()
  confidence?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  ttlSeconds?: number;
}

@Controller('runtime')
export class RuntimeController {
  constructor(
    private readonly runTokens: RunTokenService,
    private readonly runs: RunsService,
    private readonly interactions: InteractionsService,
    private readonly memory: MemoryService,
  ) {}

  @Post('runs/:runId/interactions/request')
  async requestInteraction(
    @Param('runId') runId: string,
    @Headers('x-temir-run-token') token: string | undefined,
    @Body() body: RuntimeInteractionRequestDto,
  ) {
    const verified = await this.verifyRunToken(token, runId);
    const timeoutSeconds = body.timeoutSeconds ?? 300;
    const interaction = await this.interactions.createInteractionRequest({
      interactionId: `int_${randomUUID()}`,
      runId,
      tenantId: verified.claims.tenant_id,
      interactionName: body.interactionName,
      prompt: body.prompt ?? body.interactionName,
      context: body.context ?? null,
      inputsSchema: body.inputsSchema ?? [],
      dynamicOptions: body.dynamicOptions ?? null,
      priority: body.priority ?? 'normal',
      requiresApproval: body.requiresApproval ?? false,
      sequence: 1,
      deadline: new Date(Date.now() + timeoutSeconds * 1000),
    });

    return {
      interactionId: interaction.interactionId,
      status: interaction.status,
      deadline: interaction.deadline.toISOString(),
    };
  }

  @Get('runs/:runId/interactions/:interactionId')
  async getInteraction(
    @Param('runId') runId: string,
    @Param('interactionId') interactionId: string,
    @Headers('x-temir-run-token') token: string | undefined,
  ) {
    const verified = await this.verifyRunToken(token, runId);
    const interaction = await this.interactions.getInteractionById(
      runId,
      interactionId,
      verified.claims.tenant_id,
    );

    return {
      interactionId: interaction.interactionId,
      status: interaction.status,
      responseAction: interaction.responseAction,
      responseData: interaction.responseData,
      responderType: interaction.responderType,
      responderId: interaction.responderId,
      deadline: interaction.deadline.toISOString(),
      respondedAt: interaction.respondedAt?.toISOString() ?? null,
    };
  }

  @Post('runs/:runId/interactions/:interactionId/timeout')
  async markInteractionTimedOut(
    @Param('runId') runId: string,
    @Param('interactionId') interactionId: string,
    @Headers('x-temir-run-token') token: string | undefined,
    @Body() body: RuntimeInteractionTimeoutDto,
  ) {
    const verified = await this.verifyRunToken(token, runId);
    await this.interactions.markInteractionTimedOut(
      runId,
      interactionId,
      verified.claims.tenant_id,
      body.resumeStatus === RunStatus.Running ? RunStatus.Running : undefined,
    );
    return { ok: true };
  }

  @Post('runs/:runId/delegations')
  async createDelegatedRun(
    @Param('runId') runId: string,
    @Headers('x-temir-run-token') token: string | undefined,
    @Body() body: RuntimeDelegationRequestDto,
  ) {
    const verified = await this.verifyRunToken(token, runId);
    return this.runs.startDelegatedRun({
      parentRunId: runId,
      tenantId: verified.claims.tenant_id,
      targetHelperId: body.targetHelperId,
      targetVersion: body.targetVersion,
      inputs: body.inputs,
      budgetCeilingMinor: body.budgetCeilingMinor,
      timeoutMs: body.timeoutMs,
      awaitResult: body.awaitResult,
      instructions: body.instructions,
      metadata: body.metadata,
    });
  }

  @Get('runs/:runId/delegations/:childRunId')
  async getDelegatedRun(
    @Param('runId') runId: string,
    @Param('childRunId') childRunId: string,
    @Headers('x-temir-run-token') token: string | undefined,
  ) {
    const verified = await this.verifyRunToken(token, runId);
    const childRun = await this.runs.getDelegatedRun(runId, childRunId, verified.claims.tenant_id);

    return {
      runId: childRun.runId,
      status: childRun.status,
      helperId: childRun.helperId,
      helperVersion: childRun.helperVersion,
      outputs: childRun.outputs,
      error: childRun.error,
      priceMinor: childRun.priceMinor,
      currency: childRun.currency,
      receiptId: childRun.receiptId,
      parentRunId: childRun.parentRunId,
      runGroupId: childRun.runGroupId,
      runDepth: childRun.runDepth,
      createdAt: childRun.createdAt.toISOString(),
      updatedAt: childRun.updatedAt.toISOString(),
    };
  }

  @Get('helpers/:helperId/memory')
  async getMemory(
    @Param('helperId') helperId: string,
    @Headers('x-temir-run-token') token: string | undefined,
    @Query('namespace') namespace: string,
    @Query('key') key: string | undefined,
    @Query('scope') scope: string | undefined,
    @Query('prefix') prefix: string | undefined,
    @Query('limit') limit: string | undefined,
  ) {
    const verified = await this.verifyHelperToken(token, helperId);
    const resolvedScope = this.resolveScope(scope);
    const scopeId = this.resolveScopeId(verified, resolvedScope, helperId);

    if (key) {
      const entry = await this.memory.getMemory(helperId, namespace, resolvedScope, scopeId, key);
      return entry
        ? {
            entryId: entry.entryId,
            key: entry.key,
            value: entry.value,
            confidence: entry.confidence,
            updatedAt: entry.updatedAt.toISOString(),
            expiresAt: entry.expiresAt?.toISOString() ?? null,
          }
        : { value: null };
    }

    const entries = await this.memory.listMemory(helperId, namespace, resolvedScope, scopeId, {
      prefix,
      limit: limit ? parseInt(limit, 10) : 100,
    });

    return {
      entries: entries.map((entry) => ({
        entryId: entry.entryId,
        key: entry.key,
        value: entry.value,
        confidence: entry.confidence,
        updatedAt: entry.updatedAt.toISOString(),
        expiresAt: entry.expiresAt?.toISOString() ?? null,
      })),
    };
  }

  @Put('helpers/:helperId/memory')
  async upsertMemory(
    @Param('helperId') helperId: string,
    @Headers('x-temir-run-token') token: string | undefined,
    @Body() body: RuntimeMemoryUpsertDto,
    @Query('scope') scope: string | undefined,
  ) {
    const verified = await this.verifyHelperToken(token, helperId);
    const resolvedScope = this.resolveScope(scope);
    const scopeId = this.resolveScopeId(verified, resolvedScope, helperId);
    const entry = await this.memory.setMemory(
      helperId,
      body.namespace,
      resolvedScope,
      scopeId,
      body.key,
      body.value,
      {
        sourceRunId: verified.claims.sub,
        confidence: typeof body.confidence === 'number' ? body.confidence : undefined,
        ttlSeconds: body.ttlSeconds,
      },
    );

    return {
      entryId: entry.entryId,
      key: entry.key,
      updatedAt: entry.updatedAt.toISOString(),
    };
  }

  @Delete('helpers/:helperId/memory')
  async deleteMemory(
    @Param('helperId') helperId: string,
    @Headers('x-temir-run-token') token: string | undefined,
    @Query('namespace') namespace: string | undefined,
    @Query('key') key: string | undefined,
    @Query('scope') scope: string | undefined,
  ) {
    const verified = await this.verifyHelperToken(token, helperId);
    const resolvedScope = this.resolveScope(scope);
    const scopeId = this.resolveScopeId(verified, resolvedScope, helperId);

    if (key && namespace) {
      return {
        deleted: await this.memory.deleteMemory(helperId, namespace, resolvedScope, scopeId, key),
      };
    }

    return {
      deletedCount: await this.memory.deleteByScope(helperId, resolvedScope, scopeId),
    };
  }

  private async verifyRunToken(
    token: string | undefined,
    runId: string,
  ): Promise<VerifiedRunToken> {
    if (!token) {
      throw new UnauthorizedException('Missing x-temir-run-token header');
    }

    const verified = await this.runTokens.verifyToken(token);
    if (verified.claims.sub !== runId) {
      throw new ForbiddenException(`Run token is not valid for run ${runId}`);
    }
    return verified;
  }

  private async verifyHelperToken(
    token: string | undefined,
    helperId: string,
  ): Promise<VerifiedRunToken> {
    if (!token) {
      throw new UnauthorizedException('Missing x-temir-run-token header');
    }

    const verified = await this.runTokens.verifyToken(token);
    if (verified.claims.helper_id !== helperId) {
      throw new ForbiddenException(`Run token is not valid for helper ${helperId}`);
    }
    return verified;
  }

  private resolveScope(scope: string | undefined): MemoryScope {
    if (!scope) {
      return 'tenant';
    }
    if (scope === 'global' || scope === 'tenant' || scope === 'user' || scope === 'session') {
      return scope;
    }
    throw new BadRequestException(`Unsupported memory scope ${scope}`);
  }

  private resolveScopeId(
    verified: VerifiedRunToken,
    scope: MemoryScope,
    helperId: string,
  ): string {
    switch (scope) {
      case 'global':
        return helperId;
      case 'tenant':
        return verified.claims.tenant_id;
      case 'user': {
        const userContext = verified.claims.user_context;
        const userId =
          userContext && typeof userContext === 'object'
            ? (userContext.id as string | undefined)
            : undefined;
        if (!userId) {
          throw new ForbiddenException('Run token does not include user context for user scope');
        }
        return userId;
      }
      case 'session':
        return verified.claims.sub;
    }
  }
}
