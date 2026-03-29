import { Injectable } from '@nestjs/common';
import type { HelperManifest } from '@temir/schemas';

import { HelpersRepository } from '../runs/repositories/helpers.repository';

export interface CatalogListFilters {
  modelType?: HelperManifest['model_type'];
  inputType?: string;
  outputType?: string;
  interactionMode?: string;
  supportsStreaming?: boolean;
  supportsInteraction?: boolean;
  provider?: string;
  surface?: string;
  q?: string;
  limit?: number;
}

@Injectable()
export class CatalogService {
  constructor(private readonly helpers: HelpersRepository) {}

  async listHelpers(filters: CatalogListFilters = {}) {
    const helpers = await this.helpers.listLatestPublished();
    const filtered = helpers
      .filter((helper) => this.matchesFilters(helper, filters))
      .sort((left, right) => this.compareHelpers(left, right, filters.q))
      .slice(0, filters.limit ?? helpers.length);

    return filtered.map((helper) => ({
      helperId: helper.helperId,
      version: helper.version,
      manifest: helper.manifest,
      createdAt: helper.createdAt?.toISOString(),
    }));
  }

  async getHelper(helperId: string, version?: string) {
    const helperVersion = version
      ? await this.helpers.findPublishedVersionOrThrow(helperId, version)
      : await this.helpers.findLatestPublished(helperId);

    return {
      helperId: helperVersion.helperId,
      version: helperVersion.version,
      manifest: helperVersion.manifest,
      createdAt: helperVersion.createdAt?.toISOString(),
    };
  }

  private matchesFilters(
    helper: Awaited<ReturnType<HelpersRepository['findLatestPublished']>>,
    filters: CatalogListFilters,
  ): boolean {
    const manifest = helper.manifest;
    const capabilities = manifest.model_capabilities;
    const adapterProvider = manifest.adapter?.provider?.toLowerCase();
    const normalizedProvider = filters.provider?.trim().toLowerCase();
    const normalizedSurface = filters.surface?.trim().toLowerCase();
    const normalizedInputType = filters.inputType?.trim().toLowerCase();
    const normalizedOutputType = filters.outputType?.trim().toLowerCase();
    const normalizedInteractionMode = filters.interactionMode?.trim().toLowerCase();

    if (filters.modelType && manifest.model_type !== filters.modelType) {
      return false;
    }

    if (
      normalizedInputType &&
      !capabilities?.input_types?.some((value) => value.toLowerCase() === normalizedInputType)
    ) {
      return false;
    }

    if (
      normalizedOutputType &&
      !capabilities?.output_types?.some((value) => value.toLowerCase() === normalizedOutputType)
    ) {
      return false;
    }

    if (
      normalizedInteractionMode &&
      !capabilities?.interaction_modes?.some(
        (value) => value.toLowerCase() === normalizedInteractionMode,
      )
    ) {
      return false;
    }

    if (
      normalizedProvider &&
      (!adapterProvider || adapterProvider !== normalizedProvider)
    ) {
      return false;
    }

    if (
      normalizedSurface &&
      !manifest.surfaces?.some((value) => value.toLowerCase() === normalizedSurface)
    ) {
      return false;
    }

    if (
      filters.supportsStreaming !== undefined &&
      (capabilities?.supports_streaming ?? false) !== filters.supportsStreaming
    ) {
      return false;
    }

    if (
      filters.supportsInteraction !== undefined &&
      (capabilities?.supports_interaction ?? false) !== filters.supportsInteraction
    ) {
      return false;
    }

    if (filters.q && !this.matchesQuery(helper, filters.q)) {
      return false;
    }

    return true;
  }

  private matchesQuery(
    helper: Awaited<ReturnType<HelpersRepository['findLatestPublished']>>,
    query: string,
  ): boolean {
    const haystack = [
      helper.helperId,
      helper.manifest.name,
      helper.manifest.description,
      helper.manifest.model_type,
      helper.manifest.adapter?.provider,
      ...(helper.manifest.categories ?? []),
      ...(helper.manifest.model_capabilities?.input_types ?? []),
      ...(helper.manifest.model_capabilities?.output_types ?? []),
      ...(helper.manifest.model_capabilities?.interaction_modes ?? []),
    ]
      .filter((value): value is string => Boolean(value))
      .join(' ')
      .toLowerCase();

    return query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .every((term) => haystack.includes(term));
  }

  private compareHelpers(
    left: Awaited<ReturnType<HelpersRepository['findLatestPublished']>>,
    right: Awaited<ReturnType<HelpersRepository['findLatestPublished']>>,
    query?: string,
  ): number {
    if (query?.trim()) {
      const leftScore = this.scoreQueryMatch(left, query);
      const rightScore = this.scoreQueryMatch(right, query);
      if (leftScore !== rightScore) {
        return rightScore - leftScore;
      }
    }

    const leftTimestamp = left.publishedAt?.getTime() ?? left.createdAt?.getTime() ?? 0;
    const rightTimestamp = right.publishedAt?.getTime() ?? right.createdAt?.getTime() ?? 0;
    if (leftTimestamp !== rightTimestamp) {
      return rightTimestamp - leftTimestamp;
    }

    return left.helperId.localeCompare(right.helperId);
  }

  private scoreQueryMatch(
    helper: Awaited<ReturnType<HelpersRepository['findLatestPublished']>>,
    query: string,
  ): number {
    const normalizedQuery = query.trim().toLowerCase();
    const name = helper.manifest.name?.toLowerCase() ?? '';
    const helperId = helper.helperId.toLowerCase();
    const description = helper.manifest.description?.toLowerCase() ?? '';

    if (helperId === normalizedQuery || name === normalizedQuery) return 100;
    if (helperId.startsWith(normalizedQuery) || name.startsWith(normalizedQuery)) return 70;
    if (helperId.includes(normalizedQuery) || name.includes(normalizedQuery)) return 50;
    if (description.includes(normalizedQuery)) return 20;
    return 0;
  }
}
