import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { MarketplaceHelper } from '../types';
import { HelperCard } from './helper-card';

const mockHelper: MarketplaceHelper = {
    id: 'test-helper',
    name: 'Test Helper',
    description: 'A test helper description',
    version: '1.0.0',
    owner: 'Test Publisher',
    categories: ['productivity'],
    stats: { runs: 100, rating: 4.5 },
    price: { amount: 0, currency: 'USD', model: 'free' },
    updatedAt: '2023-01-01',
    createdAt: '2023-01-01',
    manifest: {
        schema: 'ac.manifest.v1',
        name: 'test-helper',
        version: '1.0.0',
        description: 'A test helper description',
        categories: ['productivity'],
        surfaces: ['slack'],
        owner_account_id: 'acc-1',
        pricing: { model: 'per_run', amount_minor: 0, currency: 'USD', platform_take_pct: 0 },
        inputs: [],
        outputs: [],
        permissions: { network: { allow_domains: [] } },
        dependencies: [],
        host_requirements: { level: 'L1' },
    },
};

// Mock next/link
vi.mock('next/link', () => ({
    default: ({ children, href }: { children: React.ReactNode; href: string }) => (
        <a href={href}>{children}</a>
    ),
}));

// Mock lucide-react icons
vi.mock('lucide-react', () => ({
    Star: () => <span data-testid="star-icon" />,
    Download: () => <span data-testid="download-icon" />,
    Zap: () => <span data-testid="zap-icon" />,
}));

describe('HelperCard', () => {
    it('renders helper information correctly', () => {
        render(<HelperCard helper={mockHelper} />);

        expect(screen.getByText('Test Helper')).toBeInTheDocument();
        expect(screen.getByText('A test helper description')).toBeInTheDocument();
        expect(screen.getByText(/Test Publisher/)).toBeInTheDocument();
        expect(screen.getByText('4.5')).toBeInTheDocument();
        expect(screen.getByText('(100)')).toBeInTheDocument();
    });

    it('links to the correct details page', () => {
        render(<HelperCard helper={mockHelper} />);

        const link = screen.getByRole('link');
        expect(link).toHaveAttribute('href', '/marketplace/test-helper');
    });
});
