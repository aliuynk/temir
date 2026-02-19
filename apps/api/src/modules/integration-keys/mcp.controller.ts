import { randomUUID } from 'node:crypto';

import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';

import { CreateRunDto, RunSource, RunSurface } from '../runs/dto/create-run.dto';
import { HelpersRepository } from '../runs/repositories/helpers.repository';
import { InstallsRepository } from '../runs/repositories/installs.repository';
import { RunsRepository } from '../runs/repositories/runs.repository';
import { RunsService } from '../runs/runs.service';
import { IntegrationKeyContext } from './integration-key.decorators';
import { IntegrationKeyGuard, type IntegrationKeyAuthContext } from './integration-key.guard';
import type { ListMcpToolsResponseDto, McpToolCallResponseDto } from './dto/mcp.dto';
import { McpToolCallDto } from './dto/mcp.dto';

@Controller('mcp')
@UseGuards(IntegrationKeyGuard)
export class McpController {
  constructor(
    private readonly helpers: HelpersRepository,
    private readonly installs: InstallsRepository,
    private readonly runs: RunsService,
    private readonly runsRepo: RunsRepository,
  ) {}

  @Get('tools')
  async listTools(
    @IntegrationKeyContext() key: IntegrationKeyAuthContext,
  ): Promise<ListMcpToolsResponseDto> {
    const allowed = key.allowedHelperIds ?? [];

    const tools = (
      await Promise.all(
        allowed.map(async (helperId) => {
          try {
            const latest = await this.helpers.findLatestAccessible(helperId, key.tenantId);
            if (!latest.manifest.surfaces?.includes('api')) return null;

            return {
              toolId: latest.helperId,
              name: latest.manifest.name ?? latest.helperId,
              description: latest.manifest.description ?? '',
              version: latest.version,
              manifest: latest.manifest,
            };
          } catch {
            return null;
          }
        }),
      )
    ).filter((t) => t !== null);

    return { tools };
  }

  @Post('tools/:toolId/call')
  async callTool(
    @Param('toolId') toolId: string,
    @IntegrationKeyContext() key: IntegrationKeyAuthContext,
    @Body() body: McpToolCallDto,
  ): Promise<McpToolCallResponseDto> {
    if (!key.allowedHelperIds.includes(toolId)) {
      throw new ForbiddenException('Tool is not allowed for this integration key');
    }

    const helperId = toolId;
    const helperVersionRecord = body.helperVersion
      ? await this.helpers.findVersionAccessibleOrThrow(helperId, body.helperVersion, key.tenantId)
      : await this.helpers.findLatestAccessible(helperId, key.tenantId);

    if (!helperVersionRecord.manifest.surfaces?.includes('api')) {
      throw new ForbiddenException('Helper is not available on the api surface');
    }

    const install = await this.getOrCreateApiInstall(key.tenantId, helperId);

    const runDto: CreateRunDto = {
      tenantId: key.tenantId,
      installId: install.install_id,
      helperId,
      helperVersion: helperVersionRecord.version,
      surface: RunSurface.Api,
      source: inferRunSource(helperId, helperVersionRecord.manifest),
      priceMinor: 0,
      currency: key.currency,
      inputs: body.inputs ?? {},
      metadata: {
        source: 'mcp',
        integrationKeyId: key.integrationKeyId,
        user: { id: key.actorId },
        tenant: { id: key.tenantId },
      },
    };

    const run = await this.runs.createRun(runDto, {
      integrationKey: {
        integrationKeyId: key.integrationKeyId,
        dailyBudgetMinor: key.dailyBudgetMinor,
        currency: key.currency,
      },
    });

    return {
      runId: run.runId,
      status: run.status,
      outputs: run.outputs ?? {},
      receiptId: run.receiptId ?? null,
    };
  }

  @Get('runs/:runId')
  async getRun(
    @Param('runId') runId: string,
    @IntegrationKeyContext() key: IntegrationKeyAuthContext,
  ) {
    const run = await this.runsRepo.findById(runId);
    if (!run) throw new NotFoundException(`Run ${runId} not found`);

    if (run.tenantId !== key.tenantId) {
      throw new NotFoundException(`Run ${runId} not found`);
    }

    if (run.integrationKeyId !== key.integrationKeyId) {
      throw new NotFoundException(`Run ${runId} not found`);
    }

    return this.runs.getRun(runId);
  }

  private async getOrCreateApiInstall(tenantId: string, helperId: string) {
    const existing = await this.installs.findByTenantHelperSurface(
      tenantId,
      helperId,
      RunSurface.Api,
    );
    if (existing) return existing;

    try {
      return await this.installs.create({
        installId: `inst_${randomUUID()}`,
        tenantId,
        helperId,
        surface: RunSurface.Api,
      });
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === '23505') {
        const raced = await this.installs.findByTenantHelperSurface(
          tenantId,
          helperId,
          RunSurface.Api,
        );
        if (raced) return raced;
      }
      throw err;
    }
  }
}

function inferRunSource(helperId: string, manifest: Record<string, unknown>): RunSource {
  const typed = manifest as { source?: { type?: string } };
  const type = typed.source?.type?.toLowerCase();

  if (type === 'n8n') return RunSource.N8N;
  if (type === 'openai' || type === 'openai_assistant') return RunSource.OpenAI;
  if (type === 'external_http' || type === 'http') return RunSource.ExternalHttp;
  if (type === 'huggingface' || type === 'hf') return RunSource.HuggingFace;

  if (helperId.includes('openai')) return RunSource.OpenAI;
  if (helperId.includes('hf') || helperId.includes('huggingface')) return RunSource.HuggingFace;
  if (helperId.includes('slack') || helperId.includes('summarizer')) return RunSource.ExternalHttp;

  return RunSource.N8N;
}
