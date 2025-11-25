import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { TenantService } from './tenant.service';
import { UserTenantsRepository } from './user-tenants.repository';
import type { UserTenantMembership } from './tenant.types';

describe('TenantService', () => {
  let service: TenantService;
  let repository: UserTenantsRepository;

  const mockMembership: UserTenantMembership = {
    userId: 'user_123',
    tenantId: 'tenant_abc',
    role: 'member',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockOwnerMembership: UserTenantMembership = {
    ...mockMembership,
    role: 'owner',
  };

  const mockAdminMembership: UserTenantMembership = {
    ...mockMembership,
    role: 'admin',
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TenantService,
        {
          provide: UserTenantsRepository,
          useValue: {
            findByUserId: jest.fn(),
            findMembership: jest.fn(),
            userHasAccess: jest.fn(),
            findTenantsForUser: jest.fn(),
            findByTenantId: jest.fn(),
            create: jest.fn(),
            updateRole: jest.fn(),
            remove: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<TenantService>(TenantService);
    repository = module.get<UserTenantsRepository>(UserTenantsRepository);
  });

  describe('buildTenantContext', () => {
    it('should return tenant context when user has membership', async () => {
      jest.spyOn(repository, 'findByUserId').mockResolvedValue([mockMembership]);

      const result = await service.buildTenantContext('user_123', 'tenant_abc');

      expect(result).toEqual({
        userId: 'user_123',
        tenantId: 'tenant_abc',
        role: 'member',
        memberships: [mockMembership],
      });
    });

    it('should throw ForbiddenException when user has no memberships', async () => {
      jest.spyOn(repository, 'findByUserId').mockResolvedValue([]);

      await expect(
        service.buildTenantContext('user_123', 'tenant_abc'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw ForbiddenException when user lacks membership in requested tenant', async () => {
      jest.spyOn(repository, 'findByUserId').mockResolvedValue([mockMembership]);

      await expect(
        service.buildTenantContext('user_123', 'tenant_other'),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('hasAccess', () => {
    it('should return true when user has access', async () => {
      jest.spyOn(repository, 'userHasAccess').mockResolvedValue(true);

      const result = await service.hasAccess('user_123', 'tenant_abc');

      expect(result).toBe(true);
    });

    it('should return false when user lacks access', async () => {
      jest.spyOn(repository, 'userHasAccess').mockResolvedValue(false);

      const result = await service.hasAccess('user_123', 'tenant_other');

      expect(result).toBe(false);
    });
  });

  describe('canPerform', () => {
    it('should return true when user has permission for action', async () => {
      jest.spyOn(repository, 'findMembership').mockResolvedValue(mockOwnerMembership);

      const result = await service.canPerform('user_123', 'tenant_abc', 'manage_members');

      expect(result).toBe(true);
    });

    it('should return false when user lacks permission', async () => {
      jest.spyOn(repository, 'findMembership').mockResolvedValue(mockMembership);

      const result = await service.canPerform('user_123', 'tenant_abc', 'manage_members');

      expect(result).toBe(false);
    });

    it('should return false when user is not a member', async () => {
      jest.spyOn(repository, 'findMembership').mockResolvedValue(null);

      const result = await service.canPerform('user_123', 'tenant_abc', 'read');

      expect(result).toBe(false);
    });
  });

  describe('addMember', () => {
    it('should add member when requester has permission', async () => {
      // assertCanPerform calls findMembership, then addMember calls getUserRole
      jest.spyOn(repository, 'findMembership')
        .mockResolvedValueOnce(mockOwnerMembership) // assertCanPerform check
        .mockResolvedValueOnce(mockOwnerMembership); // getUserRole after assertCanPerform
      jest.spyOn(repository, 'create').mockResolvedValue(mockMembership);

      const result = await service.addMember(
        'user_123',
        'tenant_abc',
        'user_456',
        'member',
      );

      expect(result).toEqual(mockMembership);
      expect(repository.create).toHaveBeenCalledWith({
        userId: 'user_456',
        tenantId: 'tenant_abc',
        role: 'member',
      });
    });

    it('should throw ForbiddenException when requester lacks permission', async () => {
      jest.spyOn(repository, 'findMembership')
        .mockResolvedValueOnce(mockMembership); // requester is only member, fails assertCanPerform

      await expect(
        service.addMember('user_123', 'tenant_abc', 'user_456', 'member'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw ForbiddenException when trying to assign higher role than own', async () => {
      jest.spyOn(repository, 'findMembership')
        .mockResolvedValueOnce(mockAdminMembership) // assertCanPerform check
        .mockResolvedValueOnce(mockAdminMembership); // getUserRole after assertCanPerform

      await expect(
        service.addMember('user_123', 'tenant_abc', 'user_456', 'owner'),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('updateMemberRole', () => {
    it('should update role when requester has permission', async () => {
      const targetMembership: UserTenantMembership = {
        ...mockMembership,
        userId: 'user_456',
      };
      jest.spyOn(repository, 'findMembership')
        .mockResolvedValueOnce(mockOwnerMembership) // assertCanPerform check
        .mockResolvedValueOnce(mockOwnerMembership) // getUserRole after assertCanPerform
        .mockResolvedValueOnce(targetMembership); // target user lookup
      jest.spyOn(repository, 'updateRole').mockResolvedValue({
        ...targetMembership,
        role: 'admin',
      });

      const result = await service.updateMemberRole(
        'user_123',
        'tenant_abc',
        'user_456',
        'admin',
      );

      expect(result.role).toBe('admin');
    });

    it('should throw NotFoundException when target user is not a member', async () => {
      jest.spyOn(repository, 'findMembership')
        .mockResolvedValueOnce(mockOwnerMembership) // assertCanPerform check
        .mockResolvedValueOnce(mockOwnerMembership) // getUserRole after assertCanPerform
        .mockResolvedValueOnce(null); // target user not found

      await expect(
        service.updateMemberRole('user_123', 'tenant_abc', 'user_456', 'admin'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('removeMember', () => {
    it('should remove member when requester has permission', async () => {
      const targetMembership: UserTenantMembership = {
        ...mockMembership,
        userId: 'user_456',
      };
      jest.spyOn(repository, 'findMembership')
        .mockResolvedValueOnce(mockOwnerMembership) // assertCanPerform check
        .mockResolvedValueOnce(mockOwnerMembership) // getUserRole after assertCanPerform
        .mockResolvedValueOnce(targetMembership); // target user lookup
      jest.spyOn(repository, 'remove').mockResolvedValue(true);

      await service.removeMember('user_123', 'tenant_abc', 'user_456');

      expect(repository.remove).toHaveBeenCalledWith('user_456', 'tenant_abc');
    });

    it('should prevent self-removal when only owner', async () => {
      jest.spyOn(repository, 'findByTenantId').mockResolvedValue([mockOwnerMembership]);
      jest.spyOn(repository, 'findMembership')
        .mockResolvedValueOnce(mockOwnerMembership); // assertCanPerform check

      await expect(
        service.removeMember('user_123', 'tenant_abc', 'user_123'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should allow self-removal when not the only owner', async () => {
      const otherOwner: UserTenantMembership = {
        ...mockOwnerMembership,
        userId: 'user_456',
      };
      jest.spyOn(repository, 'findByTenantId').mockResolvedValue([
        mockOwnerMembership,
        otherOwner,
      ]);
      jest.spyOn(repository, 'findMembership')
        .mockResolvedValueOnce(mockOwnerMembership) // assertCanPerform check
        .mockResolvedValueOnce(mockOwnerMembership) // getUserRole after assertCanPerform
        .mockResolvedValueOnce(mockOwnerMembership); // target user lookup (self)
      jest.spyOn(repository, 'remove').mockResolvedValue(true);

      await service.removeMember('user_123', 'tenant_abc', 'user_123');

      expect(repository.remove).toHaveBeenCalledWith('user_123', 'tenant_abc');
    });
  });
});

