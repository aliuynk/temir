import { InstallService } from './install.service';
import { RunSurface } from '../runs/dto/create-run.dto';

describe('InstallService', () => {
  const tx = { kind: 'tx' } as any;
  const transactionExecute = jest.fn();

  const installs = {
    create: jest.fn(),
    updatePricing: jest.fn(),
    findById: jest.fn(),
    getDb: jest.fn(() => ({
      transaction: () => ({
        execute: transactionExecute,
      }),
    })),
  };

  const hostedApps = {
    create: jest.fn(),
    findBySubdomain: jest.fn(),
  };

  const helpers = {
    findLatestAccessible: jest.fn(),
    findLatestPublished: jest.fn(),
  };

  const service = new InstallService(hostedApps as any, installs as any, helpers as any);

  beforeEach(() => {
    jest.clearAllMocks();
    transactionExecute.mockImplementation(async (fn: (trx: any) => Promise<unknown>) => fn(tx));
    helpers.findLatestAccessible.mockResolvedValue({
      helperId: 'helper_demo',
      version: '1.0.0',
    });
    installs.create.mockResolvedValue(undefined);
    installs.updatePricing.mockResolvedValue(undefined);
    hostedApps.create.mockResolvedValue({
      install_id: 'inst_test',
      hosted_app_id: 'ha_test',
      tenant_id: 'tenant_buyer',
      helper_id: 'helper_demo',
      subdomain: 'demo',
      price_minor: 0,
      currency: 'USD',
      published: false,
    });
  });

  it('writes free install_pricing override when hosted price is explicitly zero', async () => {
    await service.createHostedInstall({
      tenantId: 'tenant_buyer',
      helperId: 'helper_demo',
      subdomain: 'demo',
      priceMinor: 0,
      currency: 'USD',
    });

    expect(installs.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant_buyer',
        helperId: 'helper_demo',
        surface: RunSurface.Hosted,
      }),
      tx,
    );
    expect(installs.updatePricing).toHaveBeenCalledWith(
      expect.stringMatching(/^inst_/),
      { mode: 'free', currency: 'USD' },
      tx,
    );
    expect(hostedApps.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant_buyer',
        helperId: 'helper_demo',
        subdomain: 'demo',
        priceMinor: 0,
        currency: 'USD',
      }),
      tx,
    );
  });

  it('writes paid install_pricing override when hosted price is provided', async () => {
    await service.createHostedInstall({
      tenantId: 'tenant_buyer',
      helperId: 'helper_demo',
      priceMinor: 250,
      currency: 'USD',
    });

    expect(installs.updatePricing).toHaveBeenCalledWith(
      expect.stringMatching(/^inst_/),
      { mode: 'paid', currency: 'USD', paid_price_minor: 250 },
      tx,
    );
    expect(hostedApps.create).toHaveBeenCalledWith(
      expect.objectContaining({
        priceMinor: 250,
        currency: 'USD',
      }),
      tx,
    );
  });

  it('does not write install_pricing override when no hosted price input is provided', async () => {
    await service.createHostedInstall({
      tenantId: 'tenant_buyer',
      helperId: 'helper_demo',
    });

    expect(installs.updatePricing).not.toHaveBeenCalled();
    expect(hostedApps.create).toHaveBeenCalledWith(
      expect.objectContaining({
        priceMinor: 0,
        currency: 'USD',
      }),
      tx,
    );
  });
});
