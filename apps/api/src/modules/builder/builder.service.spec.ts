import type { HelperManifest } from '@temir/schemas';

import { BuilderService } from './builder.service';

describe('BuilderService', () => {
  const validManifest = {
    schema: 'temir.manifest.v1',
    name: 'helper_demo',
    version: '1.0.0',
    description: 'Demo helper',
    categories: ['productivity'],
    surfaces: ['api'],
    owner_account_id: 'owner_demo',
    inputs: [],
    outputs: [{ type: 'json', name: 'result' }],
    pricing: {
      model: 'per_run',
      amount_minor: 100,
      currency: 'USD',
      platform_take_pct: 20,
    },
    dependencies: [],
    host_requirements: { level: 'L1' },
  } as unknown as HelperManifest;

  const repo = {
    findHelperOrThrow: jest.fn(),
    findVersionOrThrow: jest.fn(),
    publishVersion: jest.fn(),
    deprecateVersion: jest.fn(),
  };

  const service = new BuilderService(repo as any);

  beforeEach(() => {
    jest.clearAllMocks();
    repo.findHelperOrThrow.mockResolvedValue({
      helper_id: 'helper_demo',
      owner_tenant_id: 'tenant_builder',
      status: 'active',
      created_at: new Date('2026-01-01T00:00:00.000Z'),
      updated_at: new Date('2026-01-01T00:00:00.000Z'),
    });
    repo.findVersionOrThrow.mockResolvedValue({
      helper_id: 'helper_demo',
      version: '1.0.0',
      manifest: validManifest,
      status: 'draft',
      created_at: new Date('2026-01-01T00:00:00.000Z'),
      published_at: null,
    });
  });

  it('publishVersion persists publication state via repository', async () => {
    jest.spyOn(service, 'validateManifest').mockReturnValue({
      valid: true,
      errors: [],
      warnings: [],
    });

    repo.publishVersion.mockResolvedValue({
      helper_id: 'helper_demo',
      version: '1.0.0',
      manifest: validManifest,
      status: 'published',
      created_at: new Date('2026-01-01T00:00:00.000Z'),
      published_at: new Date('2026-01-05T12:00:00.000Z'),
    });

    const result = await service.publishVersion('helper_demo', '1.0.0', 'tenant_builder');

    expect(repo.publishVersion).toHaveBeenCalledWith('helper_demo', '1.0.0');
    expect(result).toEqual({
      helperId: 'helper_demo',
      version: '1.0.0',
      publishedAt: '2026-01-05T12:00:00.000Z',
    });
  });

  it('deprecateVersion persists deprecation state via repository', async () => {
    repo.deprecateVersion.mockResolvedValue(undefined);

    await service.deprecateVersion('helper_demo', '1.0.0', 'tenant_builder');

    expect(repo.deprecateVersion).toHaveBeenCalledWith('helper_demo', '1.0.0');
  });
});
