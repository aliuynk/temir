'use client';

import { useState, useEffect } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  toast,
} from '@ac/ui';
import { Hash, Loader2 } from 'lucide-react';
import { isValidSlashCommand, normalizeSlashCommand } from '@ac/api-client';
import { useSlackStore } from '@/stores';
import { useConfigureSlackHelper, useSlackInstallation } from '../hooks/use-slack';
import { useHelpers } from '@/features/catalog/hooks';

/**
 * Add Helper Modal
 *
 * Modal for configuring a new helper for a Slack installation.
 * Allows setting slash command and default status.
 */

export function AddHelperModal() {
  const {
    isAddHelperModalOpen,
    closeAddHelperModal,
    selectedInstallationId,
  } = useSlackStore();

  const [selectedHelperId, setSelectedHelperId] = useState<string>('');
  const [slashCommand, setSlashCommand] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [commandError, setCommandError] = useState<string | null>(null);

  const { data: installation } = useSlackInstallation(selectedInstallationId);
  const { data: helpersData } = useHelpers();
  const configureHelper = useConfigureSlackHelper();

  // Filter helpers that support Slack surface
  const availableHelpers = helpersData?.helpers?.filter((h) =>
    h.manifest?.surfaces?.includes('slack'),
  ) ?? [];

  // Get already configured helper IDs
  const configuredHelperIds = new Set(
    installation?.helpers?.map((h) => h.helperId) ?? [],
  );

  // Helpers that can still be added
  const unconfiguredHelpers = availableHelpers.filter(
    (h) => !configuredHelperIds.has(h.helperId),
  );

  // Reset form when modal opens
  useEffect(() => {
    if (isAddHelperModalOpen) {
      setSelectedHelperId('');
      setSlashCommand('');
      setIsDefault(false);
      setCommandError(null);
    }
  }, [isAddHelperModalOpen]);

  // Validate slash command
  useEffect(() => {
    if (slashCommand && !isValidSlashCommand(slashCommand)) {
      setCommandError('Must be 1-32 characters, lowercase letters, numbers, underscores, or hyphens');
    } else {
      setCommandError(null);
    }
  }, [slashCommand]);

  const handleSubmit = async () => {
    if (!selectedInstallationId || !selectedHelperId) return;

    try {
      await configureHelper.mutateAsync({
        installationId: selectedInstallationId,
        request: {
          helperId: selectedHelperId,
          slashCommand: slashCommand ? normalizeSlashCommand(slashCommand) : undefined,
          isDefault,
        },
      });

      toast.success('Helper configured successfully');
      closeAddHelperModal();
    } catch (error) {
      console.error('Failed to configure helper:', error);
      toast.error('Failed to configure helper');
    }
  };

  const selectedHelper = availableHelpers.find((h) => h.helperId === selectedHelperId);

  return (
    <Dialog open={isAddHelperModalOpen} onOpenChange={closeAddHelperModal}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add Helper to Slack</DialogTitle>
          <DialogDescription>
            Configure a helper to respond to Slack commands in{' '}
            <strong>{installation?.installation?.teamName ?? 'this workspace'}</strong>.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Helper Selection */}
          <div className="space-y-2">
            <Label htmlFor="helper">Helper</Label>
            {unconfiguredHelpers.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                All available helpers are already configured for this workspace.
              </p>
            ) : (
              <Select value={selectedHelperId} onValueChange={setSelectedHelperId}>
                <SelectTrigger id="helper">
                  <SelectValue placeholder="Select a helper..." />
                </SelectTrigger>
                <SelectContent>
                  {unconfiguredHelpers.map((helper) => (
                    <SelectItem key={helper.helperId} value={helper.helperId}>
                      {helper.manifest?.name ?? helper.helperId}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {selectedHelper && (
              <p className="text-xs text-muted-foreground">
                {selectedHelper.manifest?.description}
              </p>
            )}
          </div>

          {/* Slash Command */}
          <div className="space-y-2">
            <Label htmlFor="command">Slash Command (optional)</Label>
            <div className="relative">
              <Hash className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="command"
                value={slashCommand}
                onChange={(e) => setSlashCommand(e.target.value.toLowerCase())}
                placeholder="summarize"
                className="pl-9"
                maxLength={32}
              />
            </div>
            {commandError ? (
              <p className="text-xs text-destructive">{commandError}</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Users will invoke with{' '}
                <code className="px-1 py-0.5 rounded bg-muted">
                  /{slashCommand || 'command'}
                </code>
              </p>
            )}
          </div>

          {/* Default Toggle */}
          <div className="flex items-center justify-between rounded-lg border p-4">
            <div className="space-y-0.5">
              <Label htmlFor="default" className="font-medium">
                Set as Default
              </Label>
              <p className="text-xs text-muted-foreground">
                Use this helper for @mentions and unrecognized commands.
              </p>
            </div>
            <Switch
              id="default"
              checked={isDefault}
              onCheckedChange={setIsDefault}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={closeAddHelperModal}>
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={
              !selectedHelperId ||
              !!commandError ||
              configureHelper.isPending
            }
          >
            {configureHelper.isPending ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Adding...
              </>
            ) : (
              'Add Helper'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


