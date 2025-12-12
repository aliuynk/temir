import type { Meta, StoryObj } from '@storybook/react';
import { CreditCard, Package, Play, TrendingUp } from 'lucide-react';
import { StatCard, StatCardGrid } from '../components/ui/stat-card';

const meta: Meta<typeof StatCard> = {
    title: 'Data Display/StatCard',
    component: StatCard,
    parameters: {
        layout: 'centered',
    },
    tags: ['autodocs'],
    argTypes: {
        trend: {
            control: 'select',
            options: ['up', 'down', 'neutral'],
        },
        loading: {
            control: 'boolean',
        },
    },
};

export default meta;
type Story = StoryObj<typeof meta>;

// ============================================================================
// Stories
// ============================================================================

export const Default: Story = {
    args: {
        title: 'Total Runs',
        value: '1,234',
        change: 12.5,
        changeLabel: 'vs yesterday',
        icon: <Play className="h-4 w-4" />,
    },
};

export const WithSparkline: Story = {
    args: {
        title: 'Total Runs',
        value: '1,234',
        change: 12.5,
        changeLabel: 'vs yesterday',
        icon: <Play className="h-4 w-4" />,
        sparklineData: [12, 18, 15, 22, 28, 25, 30],
        trend: 'up',
    },
};

export const TrendDown: Story = {
    args: {
        title: 'Failed Runs',
        value: '23',
        change: -8.3,
        changeLabel: 'vs last week',
        icon: <TrendingUp className="h-4 w-4" />,
        sparklineData: [30, 25, 28, 22, 20, 18, 15],
        trend: 'down',
    },
};

export const WithDescription: Story = {
    args: {
        title: 'Active Helpers',
        value: '12',
        icon: <Package className="h-4 w-4" />,
        description: 'Installed and active',
    },
};

export const Currency: Story = {
    args: {
        title: 'Total Spend',
        value: '$1,234.56',
        icon: <CreditCard className="h-4 w-4" />,
        description: 'This billing period',
    },
};

export const Loading: Story = {
    args: {
        title: 'Loading...',
        value: '-',
        loading: true,
    },
};

export const Grid: Story = {
    render: () => (
        <StatCardGrid columns={{ default: 1, sm: 2, lg: 4 }}>
            <StatCard
                title="Total Runs"
                value="1,234"
                change={12.5}
                changeLabel="vs yesterday"
                icon={<Play className="h-4 w-4" />}
                sparklineData={[12, 18, 15, 22, 28, 25, 30]}
            />
            <StatCard
                title="Active Helpers"
                value="12"
                icon={<Package className="h-4 w-4" />}
                description="Installed and active"
            />
            <StatCard
                title="Success Rate"
                value="98.5%"
                change={2.1}
                changeLabel="vs yesterday"
                icon={<TrendingUp className="h-4 w-4" />}
                sparklineData={[95, 96, 97, 98, 97, 98, 99]}
            />
            <StatCard
                title="Total Spend"
                value="$1,234.56"
                icon={<CreditCard className="h-4 w-4" />}
                description="This billing period"
            />
        </StatCardGrid>
    ),
};

export const GridLoading: Story = {
    render: () => (
        <StatCardGrid columns={{ default: 1, sm: 2, lg: 4 }}>
            <StatCard title="" value="-" loading />
            <StatCard title="" value="-" loading />
            <StatCard title="" value="-" loading />
            <StatCard title="" value="-" loading />
        </StatCardGrid>
    ),
};
