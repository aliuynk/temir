import type { Meta, StoryObj } from '@storybook/react';
import { useState } from 'react';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { Dialog, DialogContent, DialogTrigger } from '../components/ui/dialog';
import { CelebrationIcon, Confetti, SuccessCheckmark, SuccessModalContent } from '../components/ui/success-animations';

const meta: Meta<typeof SuccessCheckmark> = {
    title: 'Feedback/Success Animations',
    component: SuccessCheckmark,
    parameters: {
        layout: 'centered',
    },
    tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof meta>;

// ============================================================================
// Success Checkmark Stories
// ============================================================================

export const CheckmarkSmall: Story = {
    render: () => <SuccessCheckmark size="sm" message="Saved!" />,
};

export const CheckmarkMedium: Story = {
    render: () => <SuccessCheckmark size="md" message="Changes saved successfully" />,
};

export const CheckmarkLarge: Story = {
    render: () => <SuccessCheckmark size="lg" message="Payment completed" />,
};

export const CheckmarkXL: Story = {
    render: () => <SuccessCheckmark size="xl" message="Account created!" />,
};

export const CheckmarkWithDelay: Story = {
    render: () => <SuccessCheckmark size="md" delay={500} message="Delayed animation" />,
};

export const CheckmarkNoMessage: Story = {
    render: () => <SuccessCheckmark size="md" />,
};

export const CheckmarkToggle: Story = {
    render: () => {
        const [visible, setVisible] = useState(false);
        return (
            <div className="flex flex-col items-center gap-4">
                <Button onClick={() => setVisible(true)}>
                    Show Success
                </Button>
                <div className="h-32 flex items-center">
                    <SuccessCheckmark
                        visible={visible}
                        size="lg"
                        message="Task completed!"
                    />
                </div>
                {visible && (
                    <Button variant="outline" onClick={() => setVisible(false)}>
                        Reset
                    </Button>
                )}
            </div>
        );
    },
};

// ============================================================================
// Confetti Stories
// ============================================================================

export const ConfettiDefault: Story = {
    render: () => {
        const [active, setActive] = useState(false);
        return (
            <div className="flex flex-col items-center gap-4">
                <Button onClick={() => setActive(true)}>
                    🎉 Celebrate!
                </Button>
                <Confetti active={active} count={50} duration={3000} />
                {active && (
                    <Button variant="outline" onClick={() => setActive(false)}>
                        Stop
                    </Button>
                )}
            </div>
        );
    },
};

export const ConfettiMore: Story = {
    render: () => {
        const [active, setActive] = useState(false);
        return (
            <div className="flex flex-col items-center gap-4">
                <Button onClick={() => setActive(true)}>
                    🎊 Extra Confetti!
                </Button>
                <Confetti active={active} count={100} duration={5000} />
            </div>
        );
    },
};

// ============================================================================
// Success Modal Content Stories
// ============================================================================

export const SuccessModalDefault: Story = {
    render: () => (
        <Card className="w-[400px]">
            <CardContent className="pt-6">
                <SuccessModalContent
                    title="Helper Created"
                    description="Your new helper is now available in the marketplace."
                />
            </CardContent>
        </Card>
    ),
};

export const SuccessModalWithConfetti: Story = {
    render: () => (
        <Card className="w-[400px]">
            <CardContent className="pt-6">
                <SuccessModalContent
                    title="Payment Successful!"
                    description="Thank you for your purchase. A receipt has been sent to your email."
                    confetti
                />
            </CardContent>
        </Card>
    ),
};

export const SuccessModalWithAction: Story = {
    render: () => (
        <Card className="w-[400px]">
            <CardContent className="pt-6">
                <SuccessModalContent
                    title="Account Verified"
                    description="Your email has been verified successfully."
                >
                    <Button className="w-full">Continue to Dashboard</Button>
                </SuccessModalContent>
            </CardContent>
        </Card>
    ),
};

export const SuccessModalInDialog: Story = {
    render: () => (
        <Dialog defaultOpen>
            <DialogTrigger asChild>
                <Button>Open Success Dialog</Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[400px]">
                <SuccessModalContent
                    title="Run Completed"
                    description="The helper executed successfully and a receipt has been generated."
                >
                    <div className="flex gap-2 justify-center">
                        <Button variant="outline">View Receipt</Button>
                        <Button>Run Again</Button>
                    </div>
                </SuccessModalContent>
            </DialogContent>
        </Dialog>
    ),
};

// ============================================================================
// Celebration Icon Stories
// ============================================================================

export const CelebrationSmall: Story = {
    render: () => <CelebrationIcon size="sm" />,
};

export const CelebrationMedium: Story = {
    render: () => <CelebrationIcon size="md" />,
};

export const CelebrationLarge: Story = {
    render: () => <CelebrationIcon size="lg" />,
};

export const CelebrationStatic: Story = {
    render: () => <CelebrationIcon size="md" animate={false} />,
};
