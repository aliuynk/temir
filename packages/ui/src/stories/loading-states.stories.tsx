import type { Meta, StoryObj } from '@storybook/react';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { ContentOverlay, ErrorState, PageSkeleton, SectionLoading } from '../components/ui/loading-states';

const meta: Meta<typeof PageSkeleton> = {
    title: 'Feedback/Loading States',
    component: PageSkeleton,
    parameters: {
        layout: 'fullscreen',
    },
    tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof meta>;

// ============================================================================
// Page Skeleton Stories
// ============================================================================

export const DashboardSkeleton: Story = {
    render: () => (
        <div className="p-6">
            <PageSkeleton variant="dashboard" shimmer />
        </div>
    ),
};

export const ListSkeleton: Story = {
    render: () => (
        <div className="p-6">
            <PageSkeleton variant="list" shimmer />
        </div>
    ),
};

export const DetailSkeleton: Story = {
    render: () => (
        <div className="p-6">
            <PageSkeleton variant="detail" shimmer />
        </div>
    ),
};

export const FormSkeleton: Story = {
    render: () => (
        <div className="p-6">
            <PageSkeleton variant="form" shimmer />
        </div>
    ),
};

// ============================================================================
// Section Loading Stories
// ============================================================================

export const SectionLoadingSmall: Story = {
    render: () => (
        <Card>
            <CardHeader>
                <CardTitle>Section Loading (Small)</CardTitle>
            </CardHeader>
            <CardContent>
                <SectionLoading size="sm" text="Loading data..." />
            </CardContent>
        </Card>
    ),
};

export const SectionLoadingMedium: Story = {
    render: () => (
        <Card>
            <CardHeader>
                <CardTitle>Section Loading (Medium)</CardTitle>
            </CardHeader>
            <CardContent>
                <SectionLoading size="md" text="Fetching results..." />
            </CardContent>
        </Card>
    ),
};

export const SectionLoadingLarge: Story = {
    render: () => (
        <Card>
            <CardHeader>
                <CardTitle>Section Loading (Large)</CardTitle>
            </CardHeader>
            <CardContent>
                <SectionLoading size="lg" text="Processing request..." />
            </CardContent>
        </Card>
    ),
};

// ============================================================================
// Content Overlay Stories
// ============================================================================

export const OverlayVisible: Story = {
    render: () => (
        <div className="max-w-md">
            <ContentOverlay visible text="Saving changes...">
                <Card>
                    <CardHeader>
                        <CardTitle>Form Content</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <p>This content is covered by a loading overlay.</p>
                        <p className="mt-2 text-sm text-muted-foreground">
                            The overlay appears when form is being submitted.
                        </p>
                    </CardContent>
                </Card>
            </ContentOverlay>
        </div>
    ),
};

export const OverlayHidden: Story = {
    render: () => (
        <div className="max-w-md">
            <ContentOverlay visible={false}>
                <Card>
                    <CardHeader>
                        <CardTitle>Form Content</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <p>Overlay is hidden when not loading.</p>
                    </CardContent>
                </Card>
            </ContentOverlay>
        </div>
    ),
};

// ============================================================================
// Error State Stories
// ============================================================================

export const ErrorSmall: Story = {
    render: () => (
        <Card className="max-w-md">
            <CardContent className="pt-6">
                <ErrorState
                    size="sm"
                    title="Failed to load"
                    message="Could not fetch the data."
                    onRetry={() => alert('Retry clicked')}
                />
            </CardContent>
        </Card>
    ),
};

export const ErrorMedium: Story = {
    render: () => (
        <Card className="max-w-lg">
            <CardContent className="pt-6">
                <ErrorState
                    size="md"
                    title="Something went wrong"
                    message="An error occurred while loading this content. Please try again."
                    onRetry={() => alert('Retry clicked')}
                />
            </CardContent>
        </Card>
    ),
};

export const ErrorLarge: Story = {
    render: () => (
        <div className="border rounded-lg">
            <ErrorState
                size="lg"
                title="Network Error"
                message="Unable to connect to the server. Check your internet connection."
                onRetry={() => alert('Retry clicked')}
            />
        </div>
    ),
};

export const ErrorWithoutRetry: Story = {
    render: () => (
        <Card className="max-w-md">
            <CardContent className="pt-6">
                <ErrorState
                    title="Access Denied"
                    message="You don't have permission to view this content."
                />
            </CardContent>
        </Card>
    ),
};
