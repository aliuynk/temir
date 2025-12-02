'use client';

import { useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import Link from 'next/link';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  PageHeader,
  Skeleton,
  cn,
} from '@ac/ui';
import { useAuthStore } from '@/stores';
import {
  useInstalls,
  useDeleteInstall,
  type Install,
  type InstallPricing,
} from '@/features/console/hooks/use-installs';
import { PricingConfigDialog } from '@/features/console/components/pricing-config-dialog';
import { formatPricingMode, getPricingModeVariant } from '@/features/console/utils/pricing';
import type { ColumnDef } from '@tanstack/react-table';
import {
  AlertCircle,
  DollarSign,
  Gift,
  Loader2,
  MoreHorizontal,
  Package,
  Settings2,
  Timer,
  Trash2,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@ac/ui';

// ============================================================================
// Utils
// ============================================================================

function formatSurface(surface: string): string {
  const surfaces: Record<string, string> = {
    console: 'Console',
    api: 'API',
    slack: 'Slack',
    notion: 'Notion',
    hosted: 'Hosted App',
    embed: 'Embed Widget',
  };
  return surfaces[surface] ?? surface;
}

function formatDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

// ============================================================================
// Pricing Badge Component
// ============================================================================

function PricingBadge({ pricing }: { pricing: Install['pricing'] }) {
  const mode = pricing?.mode ?? 'paid';
  const variant = getPricingModeVariant(mode);

  const icon = {
    free: Gift,
    trial: Timer,
    paid: DollarSign,
  }[mode];

  const Icon = icon;

  return (
    <div className="flex items-center gap-2">
      <Badge
        variant={variant === 'success' ? 'default' : 'secondary'}
        className={cn(
          'flex items-center gap-1',
          variant === 'success' && 'bg-success text-success-foreground',
          variant === 'warning' && 'bg-warning text-warning-foreground',
        )}
      >
        <Icon className="h-3 w-3" />
        {formatPricingMode(mode)}
      </Badge>
      {mode === 'paid' && pricing?.paidPriceMinor !== undefined && (
        <span className="text-xs font-mono text-muted-foreground">
          ${(pricing.paidPriceMinor / 100).toFixed(2)}
        </span>
      )}
    </div>
  );
}

// ============================================================================
// Actions Cell Component
// ============================================================================

interface ActionsCellProps {
  install: Install;
  onConfigure: () => void;
  onDelete: () => void;
  isDeleting: boolean;
}

function ActionsCell({ install, onConfigure, onDelete, isDeleting }: ActionsCellProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8">
          <MoreHorizontal className="h-4 w-4" />
          <span className="sr-only">Open menu</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Actions</DropdownMenuLabel>
        <DropdownMenuItem onClick={onConfigure}>
          <Settings2 className="mr-2 h-4 w-4" />
          Configure Pricing
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={onDelete}
          disabled={isDeleting}
          className="text-destructive focus:text-destructive"
        >
          {isDeleting ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Trash2 className="mr-2 h-4 w-4" />
          )}
          Remove Install
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ============================================================================
// Page Component
// ============================================================================

export default function InstallsSettingsPage() {
  const { isSignedIn } = useAuth();
  const { currentTenant } = useAuthStore();

  const { data, isLoading, error, refetch } = useInstalls();
  const deleteInstall = useDeleteInstall();

  const [selectedInstall, setSelectedInstall] = useState<Install | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleConfigure = (install: Install) => {
    setSelectedInstall(install);
    setDialogOpen(true);
  };

  const handleDelete = async (installId: string) => {
    if (!confirm('Are you sure you want to remove this install? This cannot be undone.')) {
      return;
    }

    setDeletingId(installId);
    try {
      await deleteInstall.mutateAsync(installId);
    } catch (error) {
      console.error('Failed to delete install:', error);
    } finally {
      setDeletingId(null);
    }
  };

  // Table columns
  const installs = data?.installs ?? [];

  const columns: ColumnDef<Install>[] = [
    {
      accessorKey: 'helperName',
      header: 'Helper',
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-primary/10 rounded">
            <Package className="h-4 w-4 text-primary" />
          </div>
          <div>
            <span className="font-medium">{row.original.helperName}</span>
            <span className="block text-xs text-muted-foreground">
              {row.original.helperId}
            </span>
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'surface',
      header: 'Surface',
      cell: ({ row }) => (
        <Badge variant="outline">{formatSurface(row.original.surface)}</Badge>
      ),
    },
    {
      accessorKey: 'pricing',
      header: 'Pricing',
      cell: ({ row }) => <PricingBadge pricing={row.original.pricing} />,
    },
    {
      accessorKey: 'trialUsage',
      header: 'Trial Usage',
      cell: ({ row }) => {
        const { trialUsage, pricing } = row.original;
        if (!trialUsage || pricing?.mode !== 'trial') {
          return <span className="text-muted-foreground">—</span>;
        }

        return (
          <div className="text-sm">
            <span>{trialUsage.runsUsed} runs</span>
            {pricing?.trial?.runsLimit && (
              <span className="text-muted-foreground"> / {pricing.trial.runsLimit}</span>
            )}
          </div>
        );
      },
    },
    {
      accessorKey: 'createdAt',
      header: 'Installed',
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">
          {formatDate(row.original.createdAt)}
        </span>
      ),
    },
    {
      id: 'actions',
      cell: ({ row }) => (
        <ActionsCell
          install={row.original}
          onConfigure={() => handleConfigure(row.original)}
          onDelete={() => handleDelete(row.original.installId)}
          isDeleting={deletingId === row.original.installId}
        />
      ),
    },
  ];

  if (!isSignedIn || !currentTenant) {
    return (
      <div className="flex flex-col items-center justify-center h-96 text-center">
        <Package className="h-16 w-16 text-muted-foreground/50 mb-4" />
        <h2 className="text-2xl font-bold tracking-tight">Welcome to Agent Commons</h2>
        <p className="text-muted-foreground mt-2">
          Please sign in and select a workspace to manage installs.
        </p>
        <Button asChild className="mt-6">
          <Link href="/sign-in">Sign In</Link>
        </Button>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Installed Helpers"
          description="Manage pricing and configuration for your installed helpers."
        />
        <Card className="border-destructive/50">
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <AlertCircle className="h-12 w-12 text-destructive mb-4" />
            <p className="text-lg font-medium">Failed to load installs</p>
            <p className="text-muted-foreground mt-1">{error.message}</p>
            <Button variant="outline" className="mt-4" onClick={() => refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Installed Helpers"
        description="Manage pricing and configuration for your installed helpers."
      />

      <Card>
        <CardHeader>
          <CardTitle>All Installs</CardTitle>
          <CardDescription>
            Configure pricing overrides for helpers installed in your workspace.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-4">
              {[...Array(3)].map((_, i) => (
                <div key={i} className="flex items-center justify-between p-4 border rounded-lg">
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-10 w-10 rounded" />
                    <div className="space-y-2">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-3 w-24" />
                    </div>
                  </div>
                  <Skeleton className="h-6 w-16" />
                </div>
              ))}
            </div>
          ) : installs.length > 0 ? (
            <DataTable
              columns={columns}
              data={installs}
            />
          ) : (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Package className="h-12 w-12 text-muted-foreground/50 mb-4" />
              <p className="text-lg font-medium">No helpers installed</p>
              <p className="text-muted-foreground mt-1">
                Install helpers from the marketplace to see them here.
              </p>
              <Button asChild className="mt-4">
                <Link href="/marketplace">Browse Marketplace</Link>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pricing Config Dialog */}
      {selectedInstall && (
        <PricingConfigDialog
          install={selectedInstall}
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          onSuccess={() => refetch()}
        />
      )}
    </div>
  );
}
