'use client';

import { Button, PageHeader } from '@temir/ui';
import { Plus } from 'lucide-react';
import Link from 'next/link';

import { HelpersList } from '@/features/builder';

/**
 * Builder Console Page
 *
 * Lists all helpers owned by the current tenant.
 * Provides entry point for creating new helpers.
 */
export default function BuilderPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Builder"
        description="Create and manage your AI helpers."
        actions={
          <Button asChild>
            <Link href="/console/builder/new">
              <Plus className="h-4 w-4 mr-2" />
              Create Helper
            </Link>
          </Button>
        }
      />

      <HelpersList />
    </div>
  );
}
