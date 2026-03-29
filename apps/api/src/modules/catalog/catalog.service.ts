import { Injectable } from '@nestjs/common';
import type { HelperManifest } from '@temir/schemas';

import { HelpersRepository } from '../runs/repositories/helpers.repository';
import {
  compareHelperDiscoveryResults,
  matchesHelperDiscoveryFilters,
  type HelperDiscoveryFilters,
} from './helper-discovery.util';

export interface CatalogListFilters extends HelperDiscoveryFilters {
  modelType?: HelperManifest['model_type'];
}

@Injectable()
export class CatalogService {
  constructor(private readonly helpers: HelpersRepository) {}

  async listHelpers(filters: CatalogListFilters = {}) {
    const helpers = await this.helpers.listLatestPublished();
    const filtered = helpers
      .filter((helper) => matchesHelperDiscoveryFilters(helper, filters))
      .sort((left, right) => compareHelperDiscoveryResults(left, right, filters.q))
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
}
