import type { Meta, StoryObj } from '@storybook/react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { MetricChart } from '../components/ui/metric-chart';

const meta: Meta<typeof MetricChart> = {
    title: 'Data Display/MetricChart',
    component: MetricChart,
    parameters: {
        layout: 'padded',
    },
    tags: ['autodocs'],
    argTypes: {
        type: {
            control: 'select',
            options: ['area', 'bar', 'line'],
        },
        height: {
            control: { type: 'range', min: 80, max: 300, step: 20 },
        },
        showGrid: {
            control: 'boolean',
        },
        showXAxis: {
            control: 'boolean',
        },
        showYAxis: {
            control: 'boolean',
        },
        gradient: {
            control: 'boolean',
        },
        loading: {
            control: 'boolean',
        },
    },
};

export default meta;
type Story = StoryObj<typeof meta>;

// Sample data
const weeklyData = [
    { name: 'Mon', value: 120 },
    { name: 'Tue', value: 180 },
    { name: 'Wed', value: 150 },
    { name: 'Thu', value: 220 },
    { name: 'Fri', value: 280 },
    { name: 'Sat', value: 250 },
    { name: 'Sun', value: 300 },
];

const monthlyData = [
    { name: 'Jan', value: 1200 },
    { name: 'Feb', value: 1800 },
    { name: 'Mar', value: 1500 },
    { name: 'Apr', value: 2200 },
    { name: 'May', value: 2800 },
    { name: 'Jun', value: 2500 },
    { name: 'Jul', value: 3000 },
    { name: 'Aug', value: 3200 },
    { name: 'Sep', value: 2900 },
    { name: 'Oct', value: 3400 },
    { name: 'Nov', value: 3100 },
    { name: 'Dec', value: 3800 },
];

// ============================================================================
// Stories
// ============================================================================

export const AreaChart: Story = {
    args: {
        type: 'area',
        data: weeklyData,
        height: 200,
        showXAxis: true,
        showGrid: true,
        gradient: true,
        color: 'hsl(var(--primary))',
    },
    decorators: [
        (Story) => (
            <div className="w-[500px]">
                <Story />
            </div>
        ),
    ],
};

export const LineChart: Story = {
    args: {
        type: 'line',
        data: weeklyData,
        height: 200,
        showXAxis: true,
        showGrid: true,
        gradient: false,
        color: 'hsl(var(--primary))',
    },
    decorators: [
        (Story) => (
            <div className="w-[500px]">
                <Story />
            </div>
        ),
    ],
};

export const BarChart: Story = {
    args: {
        type: 'bar',
        data: weeklyData,
        height: 200,
        showXAxis: true,
        showGrid: true,
        color: 'hsl(var(--primary))',
    },
    decorators: [
        (Story) => (
            <div className="w-[500px]">
                <Story />
            </div>
        ),
    ],
};

export const WithAxes: Story = {
    args: {
        type: 'area',
        data: monthlyData,
        height: 250,
        showXAxis: true,
        showYAxis: true,
        showGrid: true,
        gradient: true,
        color: 'hsl(var(--primary))',
    },
    decorators: [
        (Story) => (
            <div className="w-[600px]">
                <Story />
            </div>
        ),
    ],
};

export const Minimal: Story = {
    args: {
        type: 'area',
        data: weeklyData,
        height: 80,
        showXAxis: false,
        showYAxis: false,
        showGrid: false,
        gradient: true,
        showTooltip: false,
        color: 'hsl(var(--success))',
    },
    decorators: [
        (Story) => (
            <div className="w-[200px]">
                <Story />
            </div>
        ),
    ],
};

export const Loading: Story = {
    args: {
        type: 'area',
        data: [],
        height: 200,
        loading: true,
    },
    decorators: [
        (Story) => (
            <div className="w-[500px]">
                <Story />
            </div>
        ),
    ],
};

export const Empty: Story = {
    args: {
        type: 'area',
        data: [],
        height: 200,
    },
    decorators: [
        (Story) => (
            <div className="w-[500px]">
                <Story />
            </div>
        ),
    ],
};

export const InCard: Story = {
    render: () => (
        <Card className="w-[600px]">
            <CardHeader>
                <CardTitle>Weekly Activity</CardTitle>
                <CardDescription>Helper runs over the past 7 days</CardDescription>
            </CardHeader>
            <CardContent>
                <MetricChart
                    type="area"
                    data={weeklyData}
                    height={200}
                    showXAxis
                    showGrid
                    gradient
                    color="hsl(var(--primary))"
                />
            </CardContent>
        </Card>
    ),
};

export const ColorVariants: Story = {
    render: () => (
        <div className="grid grid-cols-3 gap-4 w-[700px]">
            <Card>
                <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Primary</CardTitle>
                </CardHeader>
                <CardContent>
                    <MetricChart
                        type="area"
                        data={weeklyData}
                        height={100}
                        color="hsl(var(--primary))"
                        showTooltip={false}
                    />
                </CardContent>
            </Card>
            <Card>
                <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Success</CardTitle>
                </CardHeader>
                <CardContent>
                    <MetricChart
                        type="area"
                        data={weeklyData}
                        height={100}
                        color="hsl(var(--success))"
                        showTooltip={false}
                    />
                </CardContent>
            </Card>
            <Card>
                <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Destructive</CardTitle>
                </CardHeader>
                <CardContent>
                    <MetricChart
                        type="area"
                        data={weeklyData}
                        height={100}
                        color="hsl(var(--destructive))"
                        showTooltip={false}
                    />
                </CardContent>
            </Card>
        </div>
    ),
};
