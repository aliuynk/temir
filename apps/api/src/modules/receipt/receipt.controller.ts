import {
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';

import { ReceiptService, type ReceiptListItem } from './receipt.service';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { HelpersRepository } from '../runs/repositories/helpers.repository';
import { RunsRepository } from '../runs/repositories/runs.repository';
import { TenantGuard, TenantContext, TenantParam, type TenantContextPayload } from '../tenant';

interface ListReceiptsQueryDto {
  tenantId: string;
  helperId?: string;
  startDate?: string;
  endDate?: string;
  limit?: string;
  offset?: string;
}

interface ListReceiptsResponseDto {
  receipts: ReceiptListItem[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

@Controller('receipts')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class ReceiptsListController {
  constructor(
    private readonly receipts: ReceiptService,
    private readonly runsRepo: RunsRepository,
    private readonly helpersRepo: HelpersRepository,
  ) {}

  /**
   * List receipts for a tenant with pagination and filtering.
   */
  @Get()
  @TenantParam('tenantId')
  async listReceipts(
    @Query() query: ListReceiptsQueryDto,
    @TenantContext() ctx: TenantContextPayload,
  ): Promise<ListReceiptsResponseDto> {
    if (query.tenantId !== ctx.tenantId) {
      throw new ForbiddenException('Tenant mismatch');
    }

    const limit = query.limit ? parseInt(query.limit, 10) : 20;
    const offset = query.offset ? parseInt(query.offset, 10) : 0;

    const { receipts, total } = await this.receipts.listForTenant({
      tenantId: query.tenantId,
      helperId: query.helperId,
      startDate: query.startDate ? new Date(query.startDate) : undefined,
      endDate: query.endDate ? new Date(query.endDate) : undefined,
      limit,
      offset,
    });

    // Enrich with helper names
    const helperIds = [...new Set(receipts.map((r) => r.helperId))];
    const helperNames = new Map<string, string>();

    for (const helperId of helperIds) {
      try {
        const helper = await this.helpersRepo.findLatestAccessible(helperId, ctx.tenantId);
        if (helper?.manifest) {
          const manifest = helper.manifest as { name?: string };
          helperNames.set(helperId, manifest.name ?? helperId);
        }
      } catch {
        helperNames.set(helperId, helperId);
      }
    }

    const enrichedReceipts = receipts.map((receipt) => ({
      ...receipt,
      helperName: helperNames.get(receipt.helperId) ?? receipt.helperId,
    }));

    return {
      receipts: enrichedReceipts,
      total,
      limit,
      offset,
      hasMore: offset + receipts.length < total,
    };
  }

  /**
   * Get a single receipt by ID.
   */
  @Get(':id')
  @TenantParam('tenantId')
  async getReceipt(
    @Param('id') receiptId: string,
    @Query('tenantId') _tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ) {
    const receipt = await this.receipts.getById(receiptId);

    // Verify tenant ownership via the run
    const run = await this.runsRepo.findById(receipt.runId);
    if (run && run.tenantId !== ctx.tenantId) {
      throw new ForbiddenException('Receipt does not belong to this tenant');
    }

    const verification = await this.receipts.verifyStoredReceipt(receipt);

    return {
      receiptId: receipt.receiptId,
      runId: receipt.runId,
      hostId: receipt.hostId,
      json: receipt.json,
      pdfUrl: receipt.pdfUrl,
      signature: receipt.signatureAlg
        ? {
            alg: receipt.signatureAlg,
            kid: receipt.signatureKid,
            jws: receipt.signatureJws,
          }
        : null,
      verification,
      createdAt: receipt.createdAt.toISOString(),
    };
  }
}

/**
 * Legacy controller for GET /runs/:id/receipt
 */
@Controller('runs')
@UseGuards(ClerkAuthGuard, TenantGuard)
export class ReceiptController {
  constructor(
    private readonly receipts: ReceiptService,
    private readonly runsRepo: RunsRepository,
  ) {}

  @Get(':id/receipt')
  @TenantParam('tenantId')
  async getReceipt(
    @Param('id') runId: string,
    @Query('tenantId') _tenantId: string,
    @TenantContext() ctx: TenantContextPayload,
  ) {
    try {
      const receipt = await this.receipts.getByRunId(runId);
      const run = await this.runsRepo.findById(runId);
      if (run && run.tenantId !== ctx.tenantId) {
        throw new ForbiddenException('Receipt does not belong to this tenant');
      }

      const verification = await this.receipts.verifyStoredReceipt(receipt);
      return {
        receiptId: receipt.receiptId,
        runId: receipt.runId,
        hostId: receipt.hostId,
        json: receipt.json,
        pdfUrl: receipt.pdfUrl,
        signature: receipt.signatureAlg
          ? {
              alg: receipt.signatureAlg,
              kid: receipt.signatureKid,
              jws: receipt.signatureJws,
            }
          : null,
        verification,
        createdAt: receipt.createdAt.toISOString(),
      };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw error;
    }
  }
}
