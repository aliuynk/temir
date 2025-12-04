'use client';

import Link from 'next/link';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  Skeleton,
} from '@ac/ui';
import {
  Edit,
  ExternalLink,
  MoreHorizontal,
  Package,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';

import { useHelpers, useDeleteHelper } from '../hooks/use-builder';
import type { HelperSummary } from '@ac/api-client';

/**
 * Helpers List
 *
 * Displays a list of helpers owned by the current tenant.
 * Provides actions for editing, running, and deleting helpers.
 */

export function HelpersList() {
  const { data: helpers, isLoading, error } = useHelpers();
  const deleteMutation = useDeleteHelper();

  if (isLoading) {
    return <HelpersListSkeleton />;
  }

  if (error) {
    return (
      <Card>
        <CardContent className="py-8">
          <p className="text-center text-destructive">
            Error loading helpers: {error.message}
          </p>
        </CardContent>
      </Card>
    );
  }

  if (!helpers || helpers.length === 0) {
    return (
      <EmptyState
        icon={<Package className="h-12 w-12" />}
        title="No helpers yet"
        description="Create your first AI helper to get started. You can build helpers that work across Slack, Notion, and the web."
        action={
          <Button asChild>
            <Link href="/console/builder/new">
              <Plus className="h-4 w-4 mr-2" />
              Create Your First Helper
            </Link>
          </Button>
        }
      />
    );
  }

  const handleDelete = async (helperId: string) => {
    if (confirm(`Are you sure you want to delete "${helperId}"? This cannot be undone.`)) {
      await deleteMutation.mutateAsync(helperId);
    }
  };

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {helpers.map((helper) => (
        <HelperCard
          key={helper.helperId}
          helper={helper}
          onDelete={() => handleDelete(helper.helperId)}
          isDeleting={deleteMutation.isPending}
        />
      ))}
    </div>
  );
}

// ============================================================================
// Helper Card
// ============================================================================

interface HelperCardProps {
  helper: HelperSummary;
  onDelete: () => void;
  isDeleting: boolean;
}

function HelperCard({ helper, onDelete, isDeleting }: HelperCardProps) {
  return (
    <Card className="group hover:border-primary/50 transition-colors">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Package className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base">{helper.name || helper.helperId}</CardTitle>
              <CardDescription className="text-xs">
                v{helper.latestVersion || 'draft'}
              </CardDescription>
            </div>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link href={`/console/builder/${helper.helperId}`}>
                  <Edit className="h-4 w-4 mr-2" />
                  Edit
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href={`/console/helpers/${helper.helperId}`}>
                  <Play className="h-4 w-4 mr-2" />
                  Run
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href={`/marketplace/${helper.helperId}`}>
                  <ExternalLink className="h-4 w-4 mr-2" />
                  View in Marketplace
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={onDelete}
                disabled={isDeleting}
                className="text-destructive focus:text-destructive"
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground line-clamp-2 mb-4">
          {helper.description || 'No description provided'}
        </p>

        <div className="flex flex-wrap gap-1.5">
          {helper.surfaces?.map((surface) => (
            <Badge key={surface} variant="secondary" className="text-xs">
              {surface}
            </Badge>
          ))}
        </div>

        {helper.categories && helper.categories.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {helper.categories.slice(0, 3).map((cat) => (
              <Badge key={cat} variant="outline" className="text-xs">
                {cat}
              </Badge>
            ))}
            {helper.categories.length > 3 && (
              <Badge variant="outline" className="text-xs">
                +{helper.categories.length - 3}
              </Badge>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ============================================================================
// Skeleton
// ============================================================================

function HelpersListSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <Card key={i}>
          <CardHeader className="pb-3">
            <div className="flex items-start gap-3">
              <Skeleton className="h-10 w-10 rounded-lg" />
              <div className="space-y-2">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-16" />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Skeleton className="h-4 w-full mb-2" />
            <Skeleton className="h-4 w-3/4 mb-4" />
            <div className="flex gap-2">
              <Skeleton className="h-5 w-12" />
              <Skeleton className="h-5 w-16" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}


