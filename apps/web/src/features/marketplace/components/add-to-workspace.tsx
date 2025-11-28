'use client';

import { useAuth, useUser } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { createInstall, listInstalls, type RunSurface } from '@ac/api-client';
import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@ac/ui';
import { Check, ChevronDown, Loader2, Plus, Terminal } from 'lucide-react';

import { useAuthStore } from '@/stores';
import type { MarketplaceHelper } from '../types';

interface AddToWorkspaceProps {
  helper: MarketplaceHelper;
  /** Surfaces available for this helper */
  availableSurfaces?: RunSurface[];
  /** Callback after successful install */
  onInstalled?: (installId: string, surface: RunSurface) => void;
}

/**
 * Button/dropdown for adding a helper to the user's workspace.
 * Handles authentication, surface selection, and install creation.
 */
export function AddToWorkspace({
  helper,
  availableSurfaces,
  onInstalled,
}: AddToWorkspaceProps) {
  const { isSignedIn, getToken } = useAuth();
  const { user } = useUser();
  const router = useRouter();
  const { currentTenant, tenants } = useAuthStore();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ surface: RunSurface; installId: string } | null>(null);
  const [showDialog, setShowDialog] = useState(false);

  // Determine available surfaces from manifest
  const surfaces: RunSurface[] = availableSurfaces ?? 
    (helper.manifest.surfaces as RunSurface[]).filter((s) => 
      ['console', 'hosted', 'embed', 'api'].includes(s)
    );

  // Default to console if available
  const defaultSurface = surfaces.includes('console' as RunSurface) 
    ? 'console' as RunSurface 
    : surfaces[0];

  const [selectedSurface, setSelectedSurface] = useState<RunSurface>(defaultSurface);

  const handleInstall = async (surface: RunSurface = selectedSurface) => {
    if (!isSignedIn) {
      // Redirect to sign-in, then back here
      router.push(`/sign-in?redirect_url=${encodeURIComponent(window.location.pathname)}`);
      return;
    }

    if (!currentTenant) {
      // User needs to create/select a workspace first
      router.push('/onboarding');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const token = await getToken();
      if (!token) {
        router.push('/sign-in');
        return;
      }

      // Check if already installed
      const existing = await listInstalls(currentTenant.id, token, {
        helperId: helper.id,
        surface,
      });

      if (existing.installs.length > 0) {
        // Already installed - show success and offer to go to console
        setSuccess({ surface, installId: existing.installs[0]!.installId });
        setShowDialog(true);
        return;
      }

      // Create new install
      const install = await createInstall(
        currentTenant.id,
        {
          helperId: helper.id,
          surface,
        },
        token,
      );

      setSuccess({ surface, installId: install.installId });
      setShowDialog(true);
      onInstalled?.(install.installId, surface);
    } catch (err) {
      console.error('Failed to install helper:', err);
      setError(err instanceof Error ? err.message : 'Failed to add to workspace');
    } finally {
      setLoading(false);
    }
  };

  // Simple button for single surface
  if (surfaces.length === 1) {
    return (
      <>
        <Button
          size="lg"
          className="w-full md:w-auto gap-2"
          onClick={() => handleInstall(surfaces[0])}
          disabled={loading}
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Plus className="h-4 w-4" />
          )}
          Add to Workspace
        </Button>

        <SuccessDialog
          open={showDialog}
          onOpenChange={setShowDialog}
          helper={helper}
          success={success}
          error={error}
        />
      </>
    );
  }

  // Dropdown for multiple surfaces
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="lg"
            className="w-full md:w-auto gap-2"
            disabled={loading}
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            Add to Workspace
            <ChevronDown className="h-4 w-4 ml-1" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel>Choose surface</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {surfaces.map((surface) => (
            <DropdownMenuItem
              key={surface}
              onClick={() => handleInstall(surface)}
              className="gap-2"
            >
              <SurfaceIcon surface={surface} />
              <span className="capitalize">{getSurfaceLabel(surface)}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <SuccessDialog
        open={showDialog}
        onOpenChange={setShowDialog}
        helper={helper}
        success={success}
        error={error}
      />
    </>
  );
}

function SuccessDialog({
  open,
  onOpenChange,
  helper,
  success,
  error,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  helper: MarketplaceHelper;
  success: { surface: RunSurface; installId: string } | null;
  error: string | null;
}) {
  const router = useRouter();

  if (error) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Installation failed</DialogTitle>
          </DialogHeader>
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  if (!success) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/20 mb-4">
            <Check className="h-6 w-6 text-green-600 dark:text-green-400" />
          </div>
          <DialogTitle className="text-center">Added to workspace!</DialogTitle>
          <DialogDescription className="text-center">
            <strong>{helper.name}</strong> has been added to your workspace
            {success.surface !== 'console' && ` for ${getSurfaceLabel(success.surface)}`}.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-col sm:flex-row gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} className="flex-1">
            Continue browsing
          </Button>
          {success.surface === 'console' && (
            <Button
              onClick={() => {
                onOpenChange(false);
                router.push(`/console/helpers/${helper.id}?installId=${success.installId}`);
              }}
              className="flex-1 gap-2"
            >
              <Terminal className="h-4 w-4" />
              Open in Console
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SurfaceIcon({ surface }: { surface: RunSurface }) {
  switch (surface) {
    case 'console':
      return <Terminal className="h-4 w-4" />;
    default:
      return <div className="h-4 w-4" />;
  }
}

function getSurfaceLabel(surface: RunSurface): string {
  const labels: Record<string, string> = {
    console: 'Console Runner',
    hosted: 'Hosted App',
    embed: 'Embed Widget',
    api: 'API Access',
    slack: 'Slack',
    notion: 'Notion',
  };
  return labels[surface] ?? surface;
}

