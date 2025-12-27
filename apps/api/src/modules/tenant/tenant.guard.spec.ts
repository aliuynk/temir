import type { ExecutionContext } from '@nestjs/common';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';

import { TENANT_CONTEXT_REQUEST_KEY } from './tenant.decorators';
import { TenantGuard } from './tenant.guard';
import { TenantService } from './tenant.service';
import type { TenantContextPayload } from './tenant.types';

describe('TenantGuard', () => {
  let guard: TenantGuard;
  let reflector: Reflector;
  let tenantService: TenantService;

  const mockTenantContext: TenantContextPayload = {
    userId: 'user_123',
    tenantId: 'tenant_abc',
    role: 'member',
    memberships: [
      {
        userId: 'user_123',
        tenantId: 'tenant_abc',
        role: 'member',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
  };

  const createMockExecutionContext = (
    overrides: {
      user?: any;
      params?: Record<string, string>;
      query?: Record<string, string>;
      body?: Record<string, unknown>;
      headers?: Record<string, string>;
    } = {},
  ): ExecutionContext => {
    const request = {
      user: 'user' in overrides ? overrides.user : { sub: 'user_123' },
      params: overrides.params ?? {},
      query: overrides.query ?? {},
      body: overrides.body ?? {},
      headers: overrides.headers ?? {},
      method: 'GET',
      url: '/test',
    };

    return {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as ExecutionContext;
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TenantGuard,
        {
          provide: Reflector,
          useValue: {
            getAllAndOverride: jest.fn(),
          },
        },
        {
          provide: TenantService,
          useValue: {
            buildTenantContext: jest.fn(),
          },
        },
      ],
    }).compile();

    guard = module.get<TenantGuard>(TenantGuard);
    reflector = module.get<Reflector>(Reflector);
    tenantService = module.get<TenantService>(TenantService);
  });

  describe('authentication', () => {
    it('should throw UnauthorizedException when user is not authenticated', async () => {
      const context = createMockExecutionContext({
        user: undefined,
        params: { tenantId: 'tenant_abc' },
      });

      await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException when user has no sub claim', async () => {
      const context = createMockExecutionContext({
        user: { name: 'test' },
        params: { tenantId: 'tenant_abc' },
      });

      await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('tenant ID extraction', () => {
    beforeEach(() => {
      jest.spyOn(tenantService, 'buildTenantContext').mockResolvedValue(mockTenantContext);
    });

    it('should extract tenant ID from route params', async () => {
      const context = createMockExecutionContext({
        params: { tenantId: 'tenant_abc' },
      });
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValueOnce(undefined) // TENANT_OPTIONAL_KEY
        .mockReturnValueOnce('tenantId') // TENANT_PARAM_KEY
        .mockReturnValueOnce(undefined); // TENANT_ACTION_KEY

      await guard.canActivate(context);

      expect(tenantService.buildTenantContext).toHaveBeenCalledWith('user_123', 'tenant_abc');
    });

    it('should extract tenant ID from query params', async () => {
      const context = createMockExecutionContext({
        query: { tenantId: 'tenant_abc' },
      });
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValueOnce(undefined) // TENANT_OPTIONAL_KEY
        .mockReturnValueOnce('tenantId') // TENANT_PARAM_KEY
        .mockReturnValueOnce(undefined); // TENANT_ACTION_KEY

      await guard.canActivate(context);

      expect(tenantService.buildTenantContext).toHaveBeenCalledWith('user_123', 'tenant_abc');
    });

    it('should extract tenant ID from body', async () => {
      const context = createMockExecutionContext({
        body: { tenantId: 'tenant_abc' },
      });
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValueOnce(undefined) // TENANT_OPTIONAL_KEY
        .mockReturnValueOnce('tenantId') // TENANT_PARAM_KEY
        .mockReturnValueOnce(undefined); // TENANT_ACTION_KEY

      await guard.canActivate(context);

      expect(tenantService.buildTenantContext).toHaveBeenCalledWith('user_123', 'tenant_abc');
    });

    it('should extract tenant ID from header', async () => {
      const context = createMockExecutionContext({
        headers: { 'x-temir-tenant-id': 'tenant_abc' },
      });
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValueOnce(undefined) // TENANT_OPTIONAL_KEY
        .mockReturnValueOnce('tenantId') // TENANT_PARAM_KEY
        .mockReturnValueOnce(undefined); // TENANT_ACTION_KEY

      await guard.canActivate(context);

      expect(tenantService.buildTenantContext).toHaveBeenCalledWith('user_123', 'tenant_abc');
    });

    it('should throw ForbiddenException when tenant ID is missing', async () => {
      const context = createMockExecutionContext();
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValueOnce(undefined) // TENANT_OPTIONAL_KEY
        .mockReturnValueOnce('tenantId'); // TENANT_PARAM_KEY

      await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    });

    it('should allow missing tenant ID when @TenantOptional is used', async () => {
      const context = createMockExecutionContext();
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValueOnce(true) // TENANT_OPTIONAL_KEY
        .mockReturnValueOnce('tenantId'); // TENANT_PARAM_KEY

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
      expect(tenantService.buildTenantContext).not.toHaveBeenCalled();
    });
  });

  describe('tenant access', () => {
    it('should allow access when user has membership in tenant', async () => {
      const context = createMockExecutionContext({
        params: { tenantId: 'tenant_abc' },
      });
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValueOnce(undefined) // TENANT_OPTIONAL_KEY
        .mockReturnValueOnce('tenantId') // TENANT_PARAM_KEY
        .mockReturnValueOnce(undefined); // TENANT_ACTION_KEY
      jest.spyOn(tenantService, 'buildTenantContext').mockResolvedValue(mockTenantContext);

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
    });

    it('should throw ForbiddenException when user lacks tenant access', async () => {
      const context = createMockExecutionContext({
        params: { tenantId: 'tenant_other' },
      });
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValueOnce(undefined) // TENANT_OPTIONAL_KEY
        .mockReturnValueOnce('tenantId') // TENANT_PARAM_KEY
        .mockReturnValueOnce(undefined); // TENANT_ACTION_KEY
      jest
        .spyOn(tenantService, 'buildTenantContext')
        .mockRejectedValue(new ForbiddenException('You do not have access to tenant tenant_other'));

      await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    });

    it('should attach tenant context to request', async () => {
      const context = createMockExecutionContext({
        params: { tenantId: 'tenant_abc' },
      });
      const request = context.switchToHttp().getRequest();
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValueOnce(undefined) // TENANT_OPTIONAL_KEY
        .mockReturnValueOnce('tenantId') // TENANT_PARAM_KEY
        .mockReturnValueOnce(undefined); // TENANT_ACTION_KEY
      jest.spyOn(tenantService, 'buildTenantContext').mockResolvedValue(mockTenantContext);

      await guard.canActivate(context);

      expect(request[TENANT_CONTEXT_REQUEST_KEY]).toEqual(mockTenantContext);
    });
  });

  describe('action permissions', () => {
    it('should allow access when user has required action permission', async () => {
      const ownerContext: TenantContextPayload = {
        ...mockTenantContext,
        role: 'owner',
      };
      const context = createMockExecutionContext({
        params: { tenantId: 'tenant_abc' },
      });
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValueOnce(undefined) // TENANT_OPTIONAL_KEY
        .mockReturnValueOnce('tenantId') // TENANT_PARAM_KEY
        .mockReturnValueOnce('manage_members'); // TENANT_ACTION_KEY
      jest.spyOn(tenantService, 'buildTenantContext').mockResolvedValue(ownerContext);

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
    });

    it('should throw ForbiddenException when user lacks required action permission', async () => {
      const context = createMockExecutionContext({
        params: { tenantId: 'tenant_abc' },
      });
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValueOnce(undefined) // TENANT_OPTIONAL_KEY
        .mockReturnValueOnce('tenantId') // TENANT_PARAM_KEY
        .mockReturnValueOnce('manage_members'); // TENANT_ACTION_KEY - requires admin+
      jest.spyOn(tenantService, 'buildTenantContext').mockResolvedValue(mockTenantContext); // role: member

      await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    });
  });
});
