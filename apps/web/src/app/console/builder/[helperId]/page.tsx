'use client';

import { useEffect } from 'react';
import { useParams } from 'next/navigation';
import { Skeleton } from '@ac/ui';

import { BuilderWizard, useHelper, useBuilderStore } from '@/features/builder';

/**
 * Edit Helper Page
 *
 * Loads an existing helper and renders the builder wizard in edit mode.
 */
export default function EditHelperPage() {
  const params = useParams();
  const helperId = params.helperId as string;
  
  const { data: helper, isLoading, error } = useHelper(helperId);
  const { startEditingHelper } = useBuilderStore();

  // Initialize edit mode when helper data is loaded
  useEffect(() => {
    if (helper?.latestVersion?.manifest) {
      startEditingHelper(
        helperId,
        helper.latestVersion.version,
        helper.latestVersion.manifest
      );
    }
  }, [helper, helperId, startEditingHelper]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-96" />
        </div>
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-[400px] w-full" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-8 text-center">
        <p className="text-destructive">Error loading helper: {error.message}</p>
      </div>
    );
  }

  if (!helper) {
    return (
      <div className="p-8 text-center">
        <p className="text-muted-foreground">Helper not found</p>
      </div>
    );
  }

  return <BuilderWizard mode="edit" helperId={helperId} />;
}


