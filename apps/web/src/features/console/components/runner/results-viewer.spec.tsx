import type { HelperManifest } from '@temir/types';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ResultsViewer } from './results-viewer';

type ManifestOutput = HelperManifest['outputs'][number];

const manifestOutputs: ManifestOutput[] = [
  { name: 'title', type: 'string', label: 'Title' },
  { name: 'score', type: 'number' },
  { name: 'approved', type: 'boolean', description: 'Review outcome' },
  { name: 'payload', type: 'json' },
  { name: 'attachment', type: 'file', mime_type: 'application/pdf' },
];

describe('ResultsViewer', () => {
  it('renders all manifest-defined outputs with values', () => {
    render(
      <ResultsViewer
        outputs={manifestOutputs}
        values={{
          title: 'Invoice draft generated',
          score: 0.92,
          approved: true,
          payload: { id: 'run_123', status: 'ok' },
          attachment: 'https://example.com/file.pdf',
        }}
      />,
    );

    expect(screen.getByText('Outputs')).toBeInTheDocument();
    expect(screen.getByText('Title')).toBeInTheDocument();
    expect(screen.getByText('Invoice draft generated')).toBeInTheDocument();
    expect(screen.getByText('0.92')).toBeInTheDocument();
    expect(screen.getByText('True')).toBeInTheDocument();
    expect(screen.getByText(/run_123/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /download file/i })).toBeInTheDocument();
  });

  it('marks missing values as not returned', () => {
    render(
      <ResultsViewer
        outputs={manifestOutputs}
        values={{
          title: 'Only title present',
        }}
      />,
    );

    expect(screen.getAllByText(/Not returned/i).length).toBeGreaterThan(0);
  });

  it('shows additional outputs not defined in the manifest', () => {
    render(
      <ResultsViewer
        outputs={manifestOutputs}
        values={{
          title: 'Hello',
          extra: { debug: true },
        }}
      />,
    );

    expect(screen.getByText(/Additional outputs/i)).toBeInTheDocument();
    expect(screen.getByText(/debug/)).toBeInTheDocument();
  });

  it('renders an empty state when no values are present yet', () => {
    render(<ResultsViewer outputs={manifestOutputs} values={undefined} />);

    expect(
      screen.getByText(/Outputs will appear here once the run completes/i),
    ).toBeInTheDocument();
  });

  it('renders a definition-free empty state when no outputs exist', () => {
    render(<ResultsViewer outputs={[]} values={{}} />);

    expect(screen.getByText(/No outputs are defined for this helper/i)).toBeInTheDocument();
  });
});
