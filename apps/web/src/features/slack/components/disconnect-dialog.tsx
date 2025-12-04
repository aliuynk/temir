'use client';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@ac/ui';
import { Loader2 } from 'lucide-react';
import { useSlackStore } from '@/stores';
import { useDisconnectSlack } from '../hooks/use-slack';

/**
 * Disconnect Confirmation Dialog
 *
 * Confirms before disconnecting a Slack workspace.
 */

interface DisconnectDialogProps {
  teamName?: string;
  onSuccess?: () => void;
}

export function DisconnectDialog({ teamName, onSuccess }: DisconnectDialogProps) {
  const {
    isDisconnectConfirmOpen,
    pendingDisconnectId,
    closeDisconnectConfirm,
  } = useSlackStore();

  const disconnectMutation = useDisconnectSlack();

  const handleDisconnect = async () => {
    if (!pendingDisconnectId) return;

    try {
      await disconnectMutation.mutateAsync(pendingDisconnectId);
      closeDisconnectConfirm();
      onSuccess?.();
    } catch (error) {
      console.error('Failed to disconnect:', error);
    }
  };

  return (
    <AlertDialog open={isDisconnectConfirmOpen} onOpenChange={closeDisconnectConfirm}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Disconnect Slack Workspace?</AlertDialogTitle>
          <AlertDialogDescription>
            {teamName ? (
              <>
                This will disconnect <strong>{teamName}</strong> from Agent Commons.
              </>
            ) : (
              'This will disconnect this workspace from Agent Commons.'
            )}
            <br />
            <br />
            • All configured helpers will stop responding
            <br />
            • Slash commands will no longer work
            <br />
            • You can reconnect anytime by installing the app again
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={disconnectMutation.isPending}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={handleDisconnect}
            disabled={disconnectMutation.isPending}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {disconnectMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Disconnecting...
              </>
            ) : (
              'Disconnect'
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}


