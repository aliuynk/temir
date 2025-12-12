import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatCard, StatCardGrid } from '../components/ui/stat-card';

describe('StatCard', () => {
    it('renders title and value', () => {
        render(<StatCard title="Total Runs" value="1,234" />);

        expect(screen.getByText('Total Runs')).toBeInTheDocument();
        expect(screen.getByText('1,234')).toBeInTheDocument();
    });

    it('renders description when provided', () => {
        render(
            <StatCard
                title="Active Helpers"
                value="12"
                description="Installed and active"
            />
        );

        expect(screen.getByText('Installed and active')).toBeInTheDocument();
    });

    it('renders positive change indicator', () => {
        render(
            <StatCard
                title="Total Runs"
                value="1,234"
                change={12.5}
                changeLabel="vs yesterday"
            />
        );

        expect(screen.getByText('+12.5%')).toBeInTheDocument();
        expect(screen.getByText('vs yesterday')).toBeInTheDocument();
    });

    it('renders negative change indicator', () => {
        render(
            <StatCard
                title="Failed Runs"
                value="23"
                change={-8.3}
            />
        );

        expect(screen.getByText('-8.3%')).toBeInTheDocument();
    });

    it('renders neutral change (0%) correctly', () => {
        render(
            <StatCard
                title="Success Rate"
                value="98%"
                change={0}
            />
        );

        expect(screen.getByText('0%')).toBeInTheDocument();
    });

    it('renders icon when provided', () => {
        const TestIcon = () => <span data-testid="test-icon">Icon</span>;
        render(<StatCard title="Test" value="100" icon={<TestIcon />} />);

        expect(screen.getByTestId('test-icon')).toBeInTheDocument();
    });

    it('renders loading skeleton when loading prop is true', () => {
        const { container } = render(<StatCard title="Test" value="100" loading />);

        // Should render skeleton elements
        expect(container.querySelectorAll('[class*="animate-shimmer"]').length).toBeGreaterThan(0);
    });

    it('renders sparkline when sparklineData is provided', () => {
        const { container } = render(
            <StatCard
                title="Test"
                value="100"
                sparklineData={[10, 20, 15, 25, 30]}
            />
        );

        // Should render an SVG for the sparkline
        expect(container.querySelector('svg')).toBeInTheDocument();
    });
});

describe('StatCardGrid', () => {
    it('renders children', () => {
        render(
            <StatCardGrid>
                <StatCard title="Card 1" value="100" />
                <StatCard title="Card 2" value="200" />
            </StatCardGrid>
        );

        expect(screen.getByText('Card 1')).toBeInTheDocument();
        expect(screen.getByText('Card 2')).toBeInTheDocument();
    });

    it('applies correct grid classes based on columns prop', () => {
        const { container } = render(
            <StatCardGrid columns={{ default: 1, sm: 2, lg: 4 }}>
                <StatCard title="Card 1" value="100" />
            </StatCardGrid>
        );

        const grid = container.firstChild;
        expect(grid).toHaveClass('grid-cols-1');
        expect(grid).toHaveClass('sm:grid-cols-2');
        expect(grid).toHaveClass('lg:grid-cols-4');
    });
});
