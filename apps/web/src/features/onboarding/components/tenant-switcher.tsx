'use client';

import { useAuth } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { listTenants } from '@ac/api-client';
import { makeTenantUrl } from '@/lib/tenant-utils';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@ac/ui';
import { Building2, Check, ChevronsUpDown, Plus, Settings } from 'lucide-react';

import { useAuthStore, type TenantInfo } from '@/stores';

export function TenantSwitcher() {
  const { getToken } = useAuth();
  const router = useRouter();
  const { currentTenant, tenants, setCurrentTenant, setTenants } = useAuthStore();
  const [loading, setLoading] = useState(false);

  // Fetch tenants on mount
  useEffect(() => {
    async function fetchTenants() {
      try {
        const token = await getToken();
        if (!token) return;

        setLoading(true);
        const { data: tenantList } = await listTenants({
          headers: { Authorization: `Bearer ${token}` },
        });

        // Convert to TenantInfo format
        const tenantInfos: TenantInfo[] = tenantList.map((t) => ({
          id: t.tenantId,
          name: t.name,
          slug: t.tenantId,
          role: t.role,
        }));

        setTenants(tenantInfos);
      } catch (err) {
        console.error('Failed to fetch tenants:', err);
      } finally {
        setLoading(false);
      }
    }

    if (tenants.length === 0) {
      fetchTenants();
    }
  }, [getToken, tenants.length, setTenants]);

  const handleSelectTenant = (tenant: TenantInfo) => {
    // Hard navigation to the new tenant subdomain
    window.location.href = makeTenantUrl(tenant.id);
  };

  const handleCreateTenant = () => {
    router.push('/onboarding');
  };

  const handleManageTenant = () => {
    router.push('/console/settings/team');
  };

  if (loading && !currentTenant) {
    return (
      <Button variant="outline" className="w-[200px] justify-between" disabled>
        <span className="flex items-center gap-2">
          <Building2 className="h-4 w-4" />
          Loading...
        </span>
      </Button>
    );
  }

  if (!currentTenant) {
    return (
      <Button
        variant="outline"
        className="w-[200px] justify-between"
        onClick={handleCreateTenant}
      >
        <span className="flex items-center gap-2">
          <Plus className="h-4 w-4" />
          Create workspace
        </span>
      </Button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          className="w-[200px] justify-between"
        >
          <span className="flex items-center gap-2 truncate">
            <Building2 className="h-4 w-4 shrink-0" />
            <span className="truncate">{currentTenant.name}</span>
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-[200px]" align="start">
        <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {tenants.map((tenant) => (
          <DropdownMenuItem
            key={tenant.id}
            onClick={() => handleSelectTenant(tenant)}
            className="flex items-center justify-between"
          >
            <span className="truncate">{tenant.name}</span>
            {tenant.id === currentTenant.id && (
              <Check className="h-4 w-4 shrink-0" />
            )}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={handleManageTenant}>
          <Settings className="mr-2 h-4 w-4" />
          Manage workspace
        </DropdownMenuItem>
        <DropdownMenuItem onClick={handleCreateTenant}>
          <Plus className="mr-2 h-4 w-4" />
          Create workspace
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

