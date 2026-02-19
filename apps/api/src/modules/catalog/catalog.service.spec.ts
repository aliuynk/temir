import type { HelperManifest } from '@temir/schemas';

import { CatalogService } from './catalog.service';

describe('CatalogService', () => {
  const helperVersion = {
    helperId: 'helper_demo',
    version: '1.2.3',
    manifest: {
      name: 'helper_demo',
    } as unknown as HelperManifest,
    status: 'published' as const,
    ownerTenantId: 'tenant_builder',
    helperStatus: 'active',
    helperVisibility: 'public',
    createdAt: new Date('2026-01-02T03:04:05.000Z'),
    publishedAt: new Date('2026-01-03T03:04:05.000Z'),
  };

  const helpersRepo = {
    listLatestPublished: jest.fn(),
    findPublishedVersionOrThrow: jest.fn(),
    findLatestPublished: jest.fn(),
  };

  const service = new CatalogService(helpersRepo as any);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('listHelpers returns only latest published helpers', async () => {
    helpersRepo.listLatestPublished.mockResolvedValue([helperVersion]);

    const result = await service.listHelpers();

    expect(helpersRepo.listLatestPublished).toHaveBeenCalledTimes(1);
    expect(result).toEqual([
      {
        helperId: 'helper_demo',
        version: '1.2.3',
        manifest: helperVersion.manifest,
        createdAt: '2026-01-02T03:04:05.000Z',
      },
    ]);
  });

  it('getHelper(version) resolves published version only', async () => {
    helpersRepo.findPublishedVersionOrThrow.mockResolvedValue(helperVersion);

    const result = await service.getHelper('helper_demo', '1.2.3');

    expect(helpersRepo.findPublishedVersionOrThrow).toHaveBeenCalledWith('helper_demo', '1.2.3');
    expect(helpersRepo.findLatestPublished).not.toHaveBeenCalled();
    expect(result.helperId).toBe('helper_demo');
    expect(result.version).toBe('1.2.3');
  });

  it('getHelper() resolves latest published version', async () => {
    helpersRepo.findLatestPublished.mockResolvedValue(helperVersion);

    const result = await service.getHelper('helper_demo');

    expect(helpersRepo.findLatestPublished).toHaveBeenCalledWith('helper_demo');
    expect(helpersRepo.findPublishedVersionOrThrow).not.toHaveBeenCalled();
    expect(result.helperId).toBe('helper_demo');
    expect(result.version).toBe('1.2.3');
  });
});
