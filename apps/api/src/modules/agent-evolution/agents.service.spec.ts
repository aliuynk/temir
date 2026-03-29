import type { HelperManifest, InstallPricing } from '@temir/schemas';

import { PolicyService } from '../policy/policy.service';
import { RunSurface } from '../runs/dto/create-run.dto';
import { AgentsService } from './agents.service';

describe('AgentsService', () => {
  const policy = new PolicyService();
  const installsRepo = {
    findByTenantId: jest.fn(),
  };
  const helpersRepo = {
    findLatestAccessible: jest.fn(),
  };

  const service = new AgentsService(installsRepo as any, helpersRepo as any, policy);

  const baseManifest = {
    name: 'image-gen',
    description: 'Generates images',
    version: '1.0.0',
    pricing: {
      model: 'per_run',
      amount_minor: 120,
      currency: 'USD',
      platform_take_pct: 20,
    },
    surfaces: ['api', 'console'],
    categories: ['image'],
    host_requirements: {
      level: 'L1',
    },
    inputs: [],
    outputs: [],
  } as unknown as HelperManifest;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns installed helpers for the tenant surface', async () => {
    installsRepo.findByTenantId.mockResolvedValue([
      {
        install_id: 'inst_image',
        tenant_id: 'tenant_1',
        helper_id: 'image-gen',
        surface: RunSurface.Api,
        install_pricing: { mode: 'paid', currency: 'USD', paid_price_minor: 150 },
        trial_runs_used: 0,
        trial_credits_used_minor: 0,
        created_at: new Date('2026-03-01T00:00:00Z'),
      },
    ]);
    helpersRepo.findLatestAccessible.mockResolvedValue({
      helperId: 'image-gen',
      version: '1.0.0',
      manifest: {
        ...baseManifest,
        model_type: 'text-to-image',
        agent: {
          callable: true,
          agentic: false,
          protocols: ['structured'],
        },
        model_capabilities: {
          input_types: ['text'],
          output_types: ['image'],
          interaction_modes: ['request_response'],
          supports_cancellation: true,
          supports_streaming: false,
          supports_interaction: false,
          supports_progress: true,
        },
      },
      status: 'published',
      ownerTenantId: null,
      helperStatus: 'active',
      helperVisibility: 'public',
      createdAt: new Date('2026-03-01T00:00:00Z'),
      publishedAt: new Date('2026-03-02T00:00:00Z'),
    });

    const result = await service.discover({ tenantId: 'tenant_1' });

    expect(installsRepo.findByTenantId).toHaveBeenCalledWith('tenant_1', {
      surface: RunSurface.Api,
    });
    expect(result.helpers).toEqual([
      expect.objectContaining({
        helperId: 'image-gen',
        installId: 'inst_image',
        callable: true,
        estimatedCostMinor: 150,
        surface: RunSurface.Api,
      }),
    ]);
  });

  it('filters discovered helpers by capability and budget', async () => {
    installsRepo.findByTenantId.mockResolvedValue([
      {
        install_id: 'inst_image',
        tenant_id: 'tenant_1',
        helper_id: 'image-gen',
        surface: RunSurface.Api,
        install_pricing: { mode: 'paid', currency: 'USD', paid_price_minor: 90 },
        trial_runs_used: 0,
        trial_credits_used_minor: 0,
        created_at: new Date('2026-03-01T00:00:00Z'),
      },
      {
        install_id: 'inst_text',
        tenant_id: 'tenant_1',
        helper_id: 'text-writer',
        surface: RunSurface.Api,
        install_pricing: { mode: 'paid', currency: 'USD', paid_price_minor: 40 },
        trial_runs_used: 0,
        trial_credits_used_minor: 0,
        created_at: new Date('2026-03-01T00:00:00Z'),
      },
    ]);
    helpersRepo.findLatestAccessible
      .mockResolvedValueOnce({
        helperId: 'image-gen',
        version: '1.0.0',
        manifest: {
          ...baseManifest,
          model_type: 'text-to-image',
          model_capabilities: {
            input_types: ['text'],
            output_types: ['image'],
            interaction_modes: ['streaming'],
            supports_cancellation: true,
            supports_streaming: true,
            supports_interaction: false,
            supports_progress: true,
          },
        },
        status: 'published',
        ownerTenantId: null,
        helperStatus: 'active',
        helperVisibility: 'public',
        createdAt: new Date('2026-03-01T00:00:00Z'),
        publishedAt: new Date('2026-03-02T00:00:00Z'),
      })
      .mockResolvedValueOnce({
        helperId: 'text-writer',
        version: '1.0.0',
        manifest: {
          ...baseManifest,
          name: 'text-writer',
          model_type: 'text-to-text',
          categories: ['writing'],
          model_capabilities: {
            input_types: ['text'],
            output_types: ['text'],
            interaction_modes: ['request_response'],
            supports_cancellation: true,
            supports_streaming: false,
            supports_interaction: false,
            supports_progress: false,
          },
        },
        status: 'published',
        ownerTenantId: null,
        helperStatus: 'active',
        helperVisibility: 'public',
        createdAt: new Date('2026-03-01T00:00:00Z'),
        publishedAt: new Date('2026-03-02T00:00:00Z'),
      });

    const result = await service.discover({
      tenantId: 'tenant_1',
      modelType: 'text-to-image',
      supportsStreaming: true,
      budgetMaxMinor: 100,
    });

    expect(result.helpers).toHaveLength(1);
    expect(result.helpers[0]?.helperId).toBe('image-gen');
  });

  it('enforces caller delegation allow-lists during runtime discovery', async () => {
    installsRepo.findByTenantId.mockResolvedValue([
      {
        install_id: 'inst_image',
        tenant_id: 'tenant_1',
        helper_id: 'image-gen',
        surface: RunSurface.Api,
        install_pricing: { mode: 'paid', currency: 'USD', paid_price_minor: 120 },
        trial_runs_used: 0,
        trial_credits_used_minor: 0,
        created_at: new Date('2026-03-01T00:00:00Z'),
      },
      {
        install_id: 'inst_audio',
        tenant_id: 'tenant_1',
        helper_id: 'audio-gen',
        surface: RunSurface.Api,
        install_pricing: { mode: 'paid', currency: 'USD', paid_price_minor: 120 },
        trial_runs_used: 0,
        trial_credits_used_minor: 0,
        created_at: new Date('2026-03-01T00:00:00Z'),
      },
    ]);

    helpersRepo.findLatestAccessible.mockImplementation(async (helperId: string) => {
      if (helperId === 'temir-ai') {
        return {
          helperId: 'temir-ai',
          version: '1.0.0',
          manifest: {
            ...baseManifest,
            name: 'Temir AI',
            agent: {
              callable: true,
              agentic: true,
              protocols: ['structured', 'streaming'],
              delegation: {
                enabled: true,
                max_depth: 3,
                allowed_helpers: [],
                allowed_categories: ['image'],
                runtime_discovery: true,
                budget_strategy: 'proportional',
              },
            },
          },
          status: 'published',
          ownerTenantId: null,
          helperStatus: 'active',
          helperVisibility: 'public',
          createdAt: new Date('2026-03-01T00:00:00Z'),
          publishedAt: new Date('2026-03-02T00:00:00Z'),
        };
      }

      return {
        helperId,
        version: '1.0.0',
        manifest: {
          ...baseManifest,
          name: helperId,
          categories: helperId === 'image-gen' ? ['image'] : ['audio'],
        },
        status: 'published',
        ownerTenantId: null,
        helperStatus: 'active',
        helperVisibility: 'public',
        createdAt: new Date('2026-03-01T00:00:00Z'),
        publishedAt: new Date('2026-03-02T00:00:00Z'),
      };
    });

    const result = await service.discover({
      tenantId: 'tenant_1',
      callerHelperId: 'temir-ai',
    });

    expect(result.helpers).toHaveLength(1);
    expect(result.helpers[0]?.helperId).toBe('image-gen');
  });

  it('uses trial pricing when the install is still within its free window', async () => {
    installsRepo.findByTenantId.mockResolvedValue([
      {
        install_id: 'inst_trial',
        tenant_id: 'tenant_1',
        helper_id: 'trial-helper',
        surface: RunSurface.Api,
        install_pricing: {
          mode: 'trial',
          currency: 'USD',
          trial: {
            runs_limit: 5,
            credits_limit_minor: 1000,
          },
        } satisfies InstallPricing,
        trial_runs_used: 1,
        trial_credits_used_minor: 0,
        created_at: new Date('2026-03-01T00:00:00Z'),
      },
    ]);
    helpersRepo.findLatestAccessible.mockResolvedValue({
      helperId: 'trial-helper',
      version: '1.0.0',
      manifest: {
        ...baseManifest,
        model_type: 'text-to-text',
      },
      status: 'published',
      ownerTenantId: null,
      helperStatus: 'active',
      helperVisibility: 'public',
      createdAt: new Date('2026-03-01T00:00:00Z'),
      publishedAt: new Date('2026-03-02T00:00:00Z'),
    });

    const result = await service.discover({ tenantId: 'tenant_1' });

    expect(result.helpers[0]?.estimatedCostMinor).toBe(0);
  });
});
