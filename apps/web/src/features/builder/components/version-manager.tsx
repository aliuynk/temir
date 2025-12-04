'use client';

import { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Label,
  Skeleton,
  Separator,
} from '@ac/ui';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Clock,
  GitBranch,
  Loader2,
  Plus,
  Rocket,
  Tag,
} from 'lucide-react';
import type { HelperVersionSummary } from '@ac/api-client';
import { incrementVersion } from '@ac/api-client';

import {
  useHelperVersions,
  useCreateVersion,
  usePublishVersion,
} from '../hooks/use-builder';
import { useBuilderStore } from '@/stores/builder-store';

/**
 * Version Manager
 *
 * Manages helper versions with support for:
 * - Viewing version history
 * - Creating new versions
 * - Publishing versions
 * - Comparing versions (future)
 */

interface VersionManagerProps {
  helperId: string;
}

export function VersionManager({ helperId }: VersionManagerProps) {
  const { data: versions, isLoading, error } = useHelperVersions(helperId);

  if (isLoading) {
    return <VersionManagerSkeleton />;
  }

  if (error) {
    return (
      <Card>
        <CardContent className="py-8">
          <div className="flex items-center justify-center gap-2 text-destructive">
            <AlertCircle className="h-4 w-4" />
            <p>Error loading versions: {error.message}</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold">Versions</h2>
          <p className="text-muted-foreground">
            Manage version history for this helper.
          </p>
        </div>
        <CreateVersionDialog helperId={helperId} currentVersion={versions?.[0]?.version} />
      </div>

      {!versions || versions.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center">
            <GitBranch className="h-8 w-8 mx-auto text-muted-foreground mb-3" />
            <p className="text-muted-foreground">No versions yet</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {versions.map((version, index) => (
            <VersionCard
              key={version.version}
              version={version}
              helperId={helperId}
              isLatest={index === 0}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Version Card
// ============================================================================

interface VersionCardProps {
  version: HelperVersionSummary;
  helperId: string;
  isLatest: boolean;
}

function VersionCard({ version, helperId, isLatest }: VersionCardProps) {
  const publishMutation = usePublishVersion();
  const [isExpanded, setIsExpanded] = useState(false);

  const handlePublish = async () => {
    await publishMutation.mutateAsync({ helperId, version: version.version });
  };

  return (
    <Card className={isLatest ? 'border-primary/50' : ''}>
      <CardHeader className="py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
              <Tag className="h-5 w-5 text-primary" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <CardTitle className="text-base">v{version.version}</CardTitle>
                {isLatest && (
                  <Badge variant="secondary" className="text-xs">
                    Latest
                  </Badge>
                )}
                <Badge
                  variant={version.status === 'published' ? 'outline' : 'secondary'}
                  className="text-xs capitalize"
                >
                  {version.status}
                </Badge>
              </div>
              <CardDescription className="flex items-center gap-2 mt-1">
                <Clock className="h-3 w-3" />
                Created {new Date(version.createdAt).toLocaleDateString()}
                {version.publishedAt && (
                  <span className="text-green-600">
                    • Published {new Date(version.publishedAt).toLocaleDateString()}
                  </span>
                )}
              </CardDescription>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {version.status === 'draft' && (
              <Button
                variant="outline"
                size="sm"
                onClick={handlePublish}
                disabled={publishMutation.isPending}
              >
                {publishMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <Rocket className="h-4 w-4 mr-1" />
                    Publish
                  </>
                )}
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsExpanded(!isExpanded)}
            >
              <ChevronDown
                className={`h-4 w-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
              />
            </Button>
          </div>
        </div>
      </CardHeader>

      {isExpanded && (
        <CardContent className="pt-0">
          <Separator className="mb-4" />
          <div className="space-y-4">
            <div>
              <h4 className="text-sm font-medium mb-2">Manifest</h4>
              <pre className="overflow-auto rounded-lg bg-muted p-4 text-xs max-h-64">
                {JSON.stringify(version.manifest, null, 2)}
              </pre>
            </div>
          </div>
        </CardContent>
      )}
    </Card>
  );
}

// ============================================================================
// Create Version Dialog
// ============================================================================

interface CreateVersionDialogProps {
  helperId: string;
  currentVersion?: string;
}

function CreateVersionDialog({ helperId, currentVersion }: CreateVersionDialogProps) {
  const [open, setOpen] = useState(false);
  const [versionType, setVersionType] = useState<'major' | 'minor' | 'patch'>('patch');
  const [customVersion, setCustomVersion] = useState('');
  const [useCustom, setUseCustom] = useState(false);

  const createMutation = useCreateVersion();
  const { draft } = useBuilderStore();

  const suggestedVersion = currentVersion
    ? incrementVersion(currentVersion, versionType)
    : '1.0.0';

  const newVersion = useCustom ? customVersion : suggestedVersion;

  const handleCreate = async () => {
    if (!newVersion) return;

    await createMutation.mutateAsync({
      helperId,
      request: {
        version: newVersion,
        manifest: { ...draft, version: newVersion } as any,
        publish: false,
      },
    });

    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="h-4 w-4 mr-2" />
          New Version
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create New Version</DialogTitle>
          <DialogDescription>
            Create a new version of your helper from the current draft.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {currentVersion && (
            <div>
              <Label className="text-muted-foreground">Current Version</Label>
              <p className="text-lg font-semibold">v{currentVersion}</p>
            </div>
          )}

          <div className="space-y-3">
            <Label>Version Increment</Label>
            <div className="grid grid-cols-3 gap-2">
              {(['patch', 'minor', 'major'] as const).map((type) => (
                <Button
                  key={type}
                  variant={versionType === type && !useCustom ? 'default' : 'outline'}
                  onClick={() => {
                    setVersionType(type);
                    setUseCustom(false);
                  }}
                  className="capitalize"
                >
                  {type}
                  <span className="ml-1 text-xs opacity-70">
                    ({incrementVersion(currentVersion || '0.0.0', type)})
                  </span>
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="custom-version"
                checked={useCustom}
                onChange={(e) => setUseCustom(e.target.checked)}
                className="h-4 w-4"
              />
              <Label htmlFor="custom-version">Use custom version</Label>
            </div>
            {useCustom && (
              <Input
                value={customVersion}
                onChange={(e) => setCustomVersion(e.target.value)}
                placeholder="1.0.0"
              />
            )}
          </div>

          <div className="rounded-lg bg-muted p-4">
            <p className="text-sm text-muted-foreground">New version will be:</p>
            <p className="text-2xl font-bold">v{newVersion}</p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleCreate}
            disabled={createMutation.isPending || !newVersion}
          >
            {createMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <Check className="h-4 w-4 mr-2" />
                Create Version
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// Skeleton
// ============================================================================

function VersionManagerSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Skeleton className="h-6 w-24" />
          <Skeleton className="h-4 w-48 mt-1" />
        </div>
        <Skeleton className="h-10 w-32" />
      </div>

      <div className="space-y-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <Card key={i}>
            <CardHeader className="py-4">
              <div className="flex items-center gap-3">
                <Skeleton className="h-10 w-10 rounded-lg" />
                <div>
                  <Skeleton className="h-5 w-24" />
                  <Skeleton className="h-3 w-36 mt-2" />
                </div>
              </div>
            </CardHeader>
          </Card>
        ))}
      </div>
    </div>
  );
}


