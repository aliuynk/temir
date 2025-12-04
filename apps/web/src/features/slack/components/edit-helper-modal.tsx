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
  Switch,
  toast,
} from '@ac/ui';
import { Hash, Loader2 } from 'lucide-react';
import { isValidSlashCommand, normalizeSlashCommand } from '@ac/api-client';
import { useSlackStore } from '@/stores';
import { useUpdateSlackHelper, useRemoveSlackHelper } from '../hooks/use-slack';

/**
 * Edit Helper Modal
 *
 * Modal for editing an existing helper configuration.
 * Allows updating slash command, default status, and removing the helper.
 */

interface EditHelperModalProps {
  installationId: string;
}

export function EditHelperModal({ installationId }: EditHelperModalProps) {
  const { helperConfig, cancelEditingHelper } = useSlackStore();
  const { editingHelperId, pendingChanges } = helperConfig;

  const [slashCommand, setSlashCommand] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [commandError, setCommandError] = useState<string | null>(null);

  const updateHelper = useUpdateSlackHelper();
  const removeHelper = useRemoveSlackHelper();

  const isOpen = !!editingHelperId;

  // Initialize form from pending changes
  useEffect(() => {
    if (pendingChanges) {
      setSlashCommand(pendingChanges.slashCommand ?? '');
      setIsDefault(pendingChanges.isDefault ?? false);
    }
  }, [pendingChanges]);

  // Validate slash command
  useEffect(() => {
    if (slashCommand && !isValidSlashCommand(slashCommand)) {
      setCommandError(
        'Must be 1-32 characters, lowercase letters, numbers, underscores, or hyphens',
      );
    } else {
      setCommandError(null);
    }
  }, [slashCommand]);

  const handleSave = async () => {
    if (!editingHelperId) return;

    try {
      await updateHelper.mutateAsync({
        installationId,
        helperInstallId: editingHelperId,
        request: {
          slashCommand: slashCommand ? normalizeSlashCommand(slashCommand) : undefined,
          isDefault,
        },
      });

      toast.success('Helper updated successfully');
      cancelEditingHelper();
    } catch (error) {
      console.error('Failed to update helper:', error);
      toast.error('Failed to update helper');
    }
  };

  const handleRemove = async () => {
    if (!editingHelperId) return;

    try {
      await removeHelper.mutateAsync({
        installationId,
        helperInstallId: editingHelperId,
      });

      toast.success('Helper removed from Slack');
      cancelEditingHelper();
    } catch (error) {
      console.error('Failed to remove helper:', error);
      toast.error('Failed to remove helper');
    }
  };

  const isLoading = updateHelper.isPending || removeHelper.isPending;

  return (
    <Dialog open={isOpen} onOpenChange={cancelEditingHelper}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Helper Configuration</DialogTitle>
          <DialogDescription>
            Update how this helper responds to Slack commands.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Helper ID (read-only) */}
          <div className="space-y-2">
            <Label className="text-muted-foreground">Helper</Label>
            <p className="font-medium">{pendingChanges?.helperId}</p>
          </div>

          {/* Slash Command */}
          <div className="space-y-2">
            <Label htmlFor="edit-command">Slash Command</Label>
            <div className="relative">
              <Hash className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="edit-command"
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
                Leave empty to disable slash command access.
              </p>
            )}
          </div>

          {/* Default Toggle */}
          <div className="flex items-center justify-between rounded-lg border p-4">
            <div className="space-y-0.5">
              <Label htmlFor="edit-default" className="font-medium">
                Set as Default
              </Label>
              <p className="text-xs text-muted-foreground">
                Use this helper for @mentions and unrecognized commands.
              </p>
            </div>
            <Switch
              id="edit-default"
              checked={isDefault}
              onCheckedChange={setIsDefault}
            />
          </div>
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          <Button
            variant="destructive"
            onClick={handleRemove}
            disabled={isLoading}
            className="sm:mr-auto"
          >
            {removeHelper.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              'Remove from Slack'
            )}
          </Button>
          <Button variant="outline" onClick={cancelEditingHelper} disabled={isLoading}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!!commandError || isLoading}>
            {updateHelper.isPending ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Saving...
              </>
            ) : (
              'Save Changes'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


