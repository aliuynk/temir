import type { Meta, StoryObj } from '@storybook/react';
import { ActivityFeed, ActivityItem, ActivitySkeleton } from '../components/ui/activity-item';

const meta: Meta<typeof ActivityItem> = {
    title: 'Data Display/ActivityItem',
    component: ActivityItem,
    parameters: {
        layout: 'padded',
    },
    tags: ['autodocs'],
    argTypes: {
        status: {
            control: 'select',
            options: ['success', 'error', 'pending', 'running', 'neutral'],
        },
        size: {
            control: 'select',
            options: ['sm', 'md', 'lg'],
        },
        animated: {
            control: 'boolean',
        },
    },
};

export default meta;
type Story = StoryObj<typeof meta>;

// ============================================================================
// Stories
// ============================================================================

export const Success: Story = {
    args: {
        title: 'Invoice Processor',
        description: 'Processed 12 invoices successfully',
        timestamp: '2m ago',
        status: 'success',
    },
};

export const Running: Story = {
    args: {
        title: 'Data Sync',
        description: 'Syncing records from external API...',
        timestamp: 'Just now',
        status: 'running',
        animated: true,
    },
};

export const Failed: Story = {
    args: {
        title: 'Email Campaign',
        description: 'Failed to connect to SMTP server',
        timestamp: '5m ago',
        status: 'error',
    },
};

export const Pending: Story = {
    args: {
        title: 'Report Generator',
        description: 'Waiting for approval',
        timestamp: '10m ago',
        status: 'pending',
    },
};

export const WithMetadata: Story = {
    args: {
        title: 'Invoice Processor',
        description: 'Duration: 2.3s',
        timestamp: '2m ago',
        status: 'success',
        metadata: 'succeeded',
    },
};

export const Feed: Story = {
    render: () => (
        <div className="max-w-md">
            <ActivityFeed showConnectors>
                <ActivityItem
                    title="Invoice Processor"
                    description="Processed 12 invoices"
                    timestamp="2m ago"
                    status="success"
                    metadata="succeeded"
                />
                <ActivityItem
                    title="Data Sync"
                    description="Syncing 500 records..."
                    timestamp="Just now"
                    status="running"
                    animated
                    metadata="running"
                />
                <ActivityItem
                    title="Email Campaign"
                    description="Failed to connect"
                    timestamp="5m ago"
                    status="error"
                    metadata="failed"
                />
                <ActivityItem
                    title="Report Generator"
                    description="Waiting for approval"
                    timestamp="10m ago"
                    status="pending"
                    metadata="pending"
                />
            </ActivityFeed>
        </div>
    ),
};

export const FeedWithoutConnectors: Story = {
    render: () => (
        <div className="max-w-md">
            <ActivityFeed showConnectors={false}>
                <ActivityItem
                    title="Invoice Processor"
                    description="Processed 12 invoices"
                    timestamp="2m ago"
                    status="success"
                />
                <ActivityItem
                    title="Data Sync"
                    description="Completed sync"
                    timestamp="5m ago"
                    status="success"
                />
                <ActivityItem
                    title="Report Generator"
                    description="Generated report"
                    timestamp="1h ago"
                    status="success"
                />
            </ActivityFeed>
        </div>
    ),
};

export const Skeleton: Story = {
    render: () => (
        <div className="max-w-md">
            <ActivitySkeleton count={4} shimmer />
        </div>
    ),
};

export const SizesComparison: Story = {
    render: () => (
        <div className="max-w-md space-y-4">
            <div>
                <p className="text-xs text-muted-foreground mb-2">Small</p>
                <ActivityItem
                    title="Invoice Processor"
                    timestamp="2m ago"
                    status="success"
                    size="sm"
                />
            </div>
            <div>
                <p className="text-xs text-muted-foreground mb-2">Medium (default)</p>
                <ActivityItem
                    title="Invoice Processor"
                    timestamp="2m ago"
                    status="success"
                    size="md"
                />
            </div>
            <div>
                <p className="text-xs text-muted-foreground mb-2">Large</p>
                <ActivityItem
                    title="Invoice Processor"
                    timestamp="2m ago"
                    status="success"
                    size="lg"
                />
            </div>
        </div>
    ),
};
