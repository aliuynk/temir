import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ErrorState, PageSkeleton, SectionLoading } from '../components/ui/loading-states';

describe('PageSkeleton', () => {
    it('renders dashboard variant', () => {
        const { container } = render(<PageSkeleton variant="dashboard" />);

        // Dashboard has stats grid with 4 items
        const skeletons = container.querySelectorAll('[class*="skeleton"], [class*="rounded-lg"]');
        expect(skeletons.length).toBeGreaterThan(0);
    });

    it('renders list variant', () => {
        const { container } = render(<PageSkeleton variant="list" />);
        expect(container.firstChild).toBeInTheDocument();
    });

    it('renders detail variant', () => {
        const { container } = render(<PageSkeleton variant="detail" />);
        expect(container.firstChild).toBeInTheDocument();
    });

    it('renders form variant', () => {
        const { container } = render(<PageSkeleton variant="form" />);
        expect(container.firstChild).toHaveClass('max-w-2xl');
    });

    it('applies shimmer animation when shimmer prop is true', () => {
        const { container } = render(<PageSkeleton variant="dashboard" shimmer />);

        const shimmerElements = container.querySelectorAll('[class*="animate-shimmer"]');
        expect(shimmerElements.length).toBeGreaterThan(0);
    });
});

describe('SectionLoading', () => {
    it('renders with default text', () => {
        render(<SectionLoading />);
        expect(screen.getByText('Loading...')).toBeInTheDocument();
    });

    it('renders with custom text', () => {
        render(<SectionLoading text="Fetching data..." />);
        expect(screen.getByText('Fetching data...')).toBeInTheDocument();
    });

    it('applies correct size classes', () => {
        const { rerender, container } = render(<SectionLoading size="sm" />);
        expect(container.firstChild).toHaveClass('py-8');

        rerender(<SectionLoading size="md" />);
        expect(container.firstChild).toHaveClass('py-16');

        rerender(<SectionLoading size="lg" />);
        expect(container.firstChild).toHaveClass('py-24');
    });

    it('renders spinning loader icon', () => {
        const { container } = render(<SectionLoading />);
        const spinner = container.querySelector('[class*="animate-spin"]');
        expect(spinner).toBeInTheDocument();
    });
});

describe('ErrorState', () => {
    it('renders default title and message', () => {
        render(<ErrorState />);

        expect(screen.getByText('Something went wrong')).toBeInTheDocument();
        expect(screen.getByText('An error occurred while loading this content.')).toBeInTheDocument();
    });

    it('renders custom title and message', () => {
        render(
            <ErrorState
                title="Network Error"
                message="Unable to connect to server."
            />
        );

        expect(screen.getByText('Network Error')).toBeInTheDocument();
        expect(screen.getByText('Unable to connect to server.')).toBeInTheDocument();
    });

    it('renders retry button when onRetry is provided', () => {
        const onRetry = vi.fn();
        render(<ErrorState onRetry={onRetry} />);

        const retryButton = screen.getByRole('button', { name: /try again/i });
        expect(retryButton).toBeInTheDocument();
    });

    it('does not render retry button when onRetry is not provided', () => {
        render(<ErrorState />);

        expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();
    });

    it('applies correct size classes', () => {
        const { rerender, container } = render(<ErrorState size="sm" />);
        expect(container.firstChild).toHaveClass('py-6');

        rerender(<ErrorState size="md" />);
        expect(container.firstChild).toHaveClass('py-12');

        rerender(<ErrorState size="lg" />);
        expect(container.firstChild).toHaveClass('py-20');
    });
});
