import { Injectable } from '@nestjs/common';

import { HelpersRepository } from '../runs/repositories/helpers.repository';

@Injectable()
export class CatalogService {
  constructor(private readonly helpers: HelpersRepository) {}

  async listHelpers() {
    const helpers = await this.helpers.listLatest();
    return helpers.map((helper) => ({
      helperId: helper.helperId,
      version: helper.version,
      manifest: helper.manifest,
      createdAt: helper.createdAt?.toISOString(),
    }));
  }

  async getHelper(helperId: string, version?: string) {
    const helperVersion = version
      ? await this.helpers.findVersionOrThrow(helperId, version)
      : await this.helpers.findLatest(helperId);

    return {
      helperId: helperVersion.helperId,
      version: helperVersion.version,
      manifest: helperVersion.manifest,
      createdAt: helperVersion.createdAt?.toISOString(),
    };
  }
}
