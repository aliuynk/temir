import type { HelperManifest } from '@ac/types';
import type { Category, MarketplaceHelper } from '../types';

const baseManifest: HelperManifest = {
    schema: 'ac.manifest.v1',
    name: 'base-helper',
    version: '1.0.0',
    description: 'Base description',
    long_description: 'Base long description',
    categories: [],
    surfaces: ['api'],
    owner_account_id: 'acct_demo',
    inputs: [],
    outputs: [],
    permissions: {},
    pricing: { model: 'per_run', amount_minor: 0, currency: 'USD', platform_take_pct: 0 },
    dependencies: [],
    guardrails: {
        data_classes: [],
        dry_run_supported: false,
    },
    host_requirements: { level: 'L1' },
    receipt: {
        redact: [],
    },
};

export const mockCategories: Category[] = [
    { id: 'all', label: 'All Helpers', count: 12 },
    { id: 'finance', label: 'Finance', count: 4 },
    { id: 'productivity', label: 'Productivity', count: 5 },
    { id: 'dev-tools', label: 'Developer Tools', count: 3 },
    { id: 'marketing', label: 'Marketing', count: 2 },
];

export const mockMarketplaceHelpers: MarketplaceHelper[] = [
    {
        id: 'invoice-helper',
        version: '0.7.0',
        name: 'Invoice Processor',
        description: 'Extract data from PDF invoices and create draft bills in Xero.',
        owner: 'Agent Commons',
        price: { amount: 0.50, currency: 'USD', model: 'per_run' },
        categories: ['finance', 'productivity'],
        stats: { runs: 1250, rating: 4.8 },
        createdAt: '2025-09-01T12:00:00Z',
        updatedAt: '2025-10-05T09:12:00Z',
        manifest: { ...baseManifest, categories: ['finance'] },
    },
    {
        id: 'slack-summarizer',
        version: '1.2.0',
        name: 'Slack Thread Summarizer',
        description: 'Get a concise summary of long Slack threads with action items.',
        owner: 'Productivity Inc.',
        price: { amount: 0.10, currency: 'USD', model: 'per_run' },
        categories: ['productivity', 'marketing'],
        stats: { runs: 8900, rating: 4.9 },
        createdAt: '2025-08-15T10:00:00Z',
        updatedAt: '2025-11-01T14:20:00Z',
        manifest: { ...baseManifest, categories: ['productivity'], surfaces: ['slack'] },
    },
    {
        id: 'code-reviewer',
        version: '2.0.1',
        name: 'Auto Code Reviewer',
        description: 'Analyze PRs for security vulnerabilities and style issues.',
        owner: 'DevSecOps Ltd.',
        price: { amount: 1.00, currency: 'USD', model: 'per_run' },
        categories: ['dev-tools'],
        stats: { runs: 450, rating: 4.5 },
        createdAt: '2025-10-01T08:30:00Z',
        updatedAt: '2025-11-10T11:15:00Z',
        manifest: { ...baseManifest, categories: ['dev-tools'] },
    },
    {
        id: 'seo-generator',
        version: '1.0.5',
        name: 'SEO Blog Post Generator',
        description: 'Generate SEO-optimized blog posts from keywords.',
        owner: 'ContentAI',
        price: { amount: 2.50, currency: 'USD', model: 'per_run' },
        categories: ['marketing'],
        stats: { runs: 2100, rating: 4.2 },
        createdAt: '2025-07-20T16:45:00Z',
        updatedAt: '2025-09-15T09:30:00Z',
        manifest: { ...baseManifest, categories: ['marketing'], surfaces: ['hosted'] },
    },
    {
        id: 'expense-categorizer',
        version: '0.9.0',
        name: 'Expense Categorizer',
        description: 'Automatically categorize bank transaction descriptions.',
        owner: 'FinTech Solutions',
        price: { amount: 0.05, currency: 'USD', model: 'per_run' },
        categories: ['finance'],
        stats: { runs: 5600, rating: 4.7 },
        createdAt: '2025-09-10T13:20:00Z',
        updatedAt: '2025-10-20T15:10:00Z',
        manifest: { ...baseManifest, categories: ['finance'], surfaces: ['notion'] },
    },
];

export async function getMarketplaceHelpers(): Promise<MarketplaceHelper[]> {
    // Simulate API delay
    return new Promise((resolve) => {
        setTimeout(() => resolve(mockMarketplaceHelpers), 500);
    });
}

export async function getMarketplaceHelper(id: string): Promise<MarketplaceHelper | undefined> {
    // Simulate API delay
    return new Promise((resolve) => {
        setTimeout(() => {
            resolve(mockMarketplaceHelpers.find((h) => h.id === id));
        }, 500);
    });
}
