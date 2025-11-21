import { ManifestForm as SharedManifestForm } from '@/features/manifest-form';
import { Badge } from '@ac/ui';
import type { ConsoleHelper } from '../../data/helpers';

interface ManifestFormProps {
  helper: ConsoleHelper;
  onSubmit: (values: Record<string, unknown>) => void;
  isRunning: boolean;
  priceLabel: string;
}

export function ManifestForm({ helper, onSubmit, isRunning, priceLabel }: ManifestFormProps) {
  return (
    <SharedManifestForm
      inputs={helper.manifest.inputs}
      onSubmit={onSubmit}
      isSubmitting={isRunning}
      badgeText={priceLabel}
      submitLabel="Run Helper"
    />
  );
}
