import { create } from 'zustand';

/**
 * Auth Store
 * 
 * Manages authentication-related client state.
 * Note: Primary auth is handled by Clerk, this store manages
 * derived state like current tenant selection.
 */

export interface TenantInfo {
  id: string;
  name: string;
  slug: string;
  role: 'owner' | 'admin' | 'member' | 'viewer';
}

interface AuthState {
  // Current tenant context
  currentTenant: TenantInfo | null;
  setCurrentTenant: (tenant: TenantInfo | null) => void;
  
  // Available tenants for the user
  tenants: TenantInfo[];
  setTenants: (tenants: TenantInfo[]) => void;
  
  // Permissions derived from role
  permissions: Set<string>;
  
  // Helper methods
  hasPermission: (permission: string) => boolean;
  canManageMembers: () => boolean;
  canManageIntegrations: () => boolean;
  canManageBilling: () => boolean;
  isOwner: () => boolean;
  isAdmin: () => boolean;
}

const ROLE_PERMISSIONS: Record<TenantInfo['role'], string[]> = {
  owner: [
    'read',
    'run',
    'manage_installs',
    'manage_members',
    'manage_integrations',
    'manage_billing',
    'delete_tenant',
  ],
  admin: [
    'read',
    'run',
    'manage_installs',
    'manage_members',
    'manage_integrations',
  ],
  member: ['read', 'run'],
  viewer: ['read'],
};

export const useAuthStore = create<AuthState>((set, get) => ({
  currentTenant: null,
  tenants: [],
  permissions: new Set<string>(),
  
  setCurrentTenant: (tenant) => {
    const permissions = tenant
      ? new Set(ROLE_PERMISSIONS[tenant.role])
      : new Set<string>();
    
    set({ currentTenant: tenant, permissions });
    
    // Persist to localStorage
    if (typeof window !== 'undefined') {
      if (tenant) {
        localStorage.setItem('ac-current-tenant', tenant.id);
      } else {
        localStorage.removeItem('ac-current-tenant');
      }
    }
  },
  
  setTenants: (tenants) => {
    set({ tenants });
    
    // Auto-select tenant if none selected
    const { currentTenant, setCurrentTenant } = get();
    if (!currentTenant && tenants.length > 0) {
      // Try to restore from localStorage
      const savedTenantId = typeof window !== 'undefined'
        ? localStorage.getItem('ac-current-tenant')
        : null;
      
      const savedTenant = tenants.find((t) => t.id === savedTenantId);
      setCurrentTenant(savedTenant ?? tenants[0] ?? null);
    }
  },
  
  hasPermission: (permission) => {
    return get().permissions.has(permission);
  },
  
  canManageMembers: () => {
    return get().permissions.has('manage_members');
  },
  
  canManageIntegrations: () => {
    return get().permissions.has('manage_integrations');
  },
  
  canManageBilling: () => {
    return get().permissions.has('manage_billing');
  },
  
  isOwner: () => {
    return get().currentTenant?.role === 'owner';
  },
  
  isAdmin: () => {
    const role = get().currentTenant?.role;
    return role === 'owner' || role === 'admin';
  },
}));

// Hook to get current tenant ID (commonly needed)
export function useCurrentTenantId(): string | null {
  return useAuthStore((state) => state.currentTenant?.id ?? null);
}

// Hook to check if user has a specific permission
export function useHasPermission(permission: string): boolean {
  return useAuthStore((state) => state.permissions.has(permission));
}

