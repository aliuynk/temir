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

  const imageHelperVersion = {
    helperId: 'image_gen',
    version: '2.0.0',
    manifest: {
      name: 'image_gen',
      description: 'Creates concept art from prompts',
      model_type: 'text-to-image',
      adapter: {
        provider: 'openai',
      },
      surfaces: ['api', 'console'],
      categories: ['image'],
      model_capabilities: {
        input_types: ['text'],
        output_types: ['image'],
        interaction_modes: ['request_response', 'streaming'],
        supports_cancellation: true,
        supports_streaming: true,
        supports_interaction: false,
        supports_progress: true,
      },
    } as unknown as HelperManifest,
    status: 'published' as const,
    ownerTenantId: 'tenant_builder',
    helperStatus: 'active',
    helperVisibility: 'public',
    createdAt: new Date('2026-01-05T03:04:05.000Z'),
    publishedAt: new Date('2026-01-06T03:04:05.000Z'),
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

  it('filters helpers by model type and capabilities for discovery', async () => {
    helpersRepo.listLatestPublished.mockResolvedValue([helperVersion, imageHelperVersion]);

    const result = await service.listHelpers({
      modelType: 'text-to-image',
      inputType: 'text',
      outputType: 'image',
      interactionMode: 'streaming',
      supportsStreaming: true,
      provider: 'openai',
      surface: 'api',
    });

    expect(result).toEqual([
      {
        helperId: 'image_gen',
        version: '2.0.0',
        manifest: imageHelperVersion.manifest,
        createdAt: '2026-01-05T03:04:05.000Z',
      },
    ]);
  });

  it('supports text query ranking and limit', async () => {
    helpersRepo.listLatestPublished.mockResolvedValue([
      {
        ...helperVersion,
        helperId: 'ship-drafter',
        manifest: {
          name: 'Ship Drafter',
          description: 'Technical ship drawings and schematics',
        } as unknown as HelperManifest,
      },
      {
        ...imageHelperVersion,
        helperId: 'ship-concept',
        manifest: {
          ...imageHelperVersion.manifest,
          name: 'Ship Concept',
          description: 'Concept art for ships',
        } as unknown as HelperManifest,
      },
    ]);

    const result = await service.listHelpers({ q: 'ship', limit: 1 });

    expect(result).toHaveLength(1);
    expect(result[0]?.helperId).toBe('ship-concept');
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
