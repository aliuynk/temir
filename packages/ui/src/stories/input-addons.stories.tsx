import type { Meta, StoryObj } from '@storybook/react';
import { Lock, Mail, Search, User } from 'lucide-react';
import { useState } from 'react';
import { CharacterCountInput, CurrencyInput, InputWithAddon } from '../components/ui/input-addons';

const meta: Meta<typeof InputWithAddon> = {
    title: 'Form/Input Addons',
    component: InputWithAddon,
    parameters: {
        layout: 'centered',
    },
    tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof meta>;

// ============================================================================
// Input With Addon Stories
// ============================================================================

export const LeadingIcon: Story = {
    render: () => (
        <div className="w-[300px]">
            <InputWithAddon
                leadingIcon={<Search className="h-4 w-4" />}
                placeholder="Search..."
            />
        </div>
    ),
};

export const TrailingIcon: Story = {
    render: () => (
        <div className="w-[300px]">
            <InputWithAddon
                trailingIcon={<Mail className="h-4 w-4" />}
                placeholder="Enter your email"
                type="email"
            />
        </div>
    ),
};

export const LeadingAddon: Story = {
    render: () => (
        <div className="w-[350px]">
            <InputWithAddon
                leadingAddon="https://"
                placeholder="example.com"
            />
        </div>
    ),
};

export const TrailingAddon: Story = {
    render: () => (
        <div className="w-[300px]">
            <InputWithAddon
                trailingAddon=".com"
                placeholder="yoursite"
            />
        </div>
    ),
};

export const BothAddons: Story = {
    render: () => (
        <div className="w-[400px]">
            <InputWithAddon
                leadingAddon="https://"
                trailingAddon=".vercel.app"
                placeholder="project-name"
            />
        </div>
    ),
};

export const ErrorState: Story = {
    render: () => (
        <div className="w-[300px] space-y-2">
            <InputWithAddon
                leadingIcon={<Mail className="h-4 w-4" />}
                placeholder="Email"
                error
            />
            <p className="text-sm text-destructive">Please enter a valid email</p>
        </div>
    ),
};

export const SuccessState: Story = {
    render: () => (
        <div className="w-[300px] space-y-2">
            <InputWithAddon
                leadingIcon={<User className="h-4 w-4" />}
                placeholder="Username"
                value="available_username"
                success
            />
            <p className="text-sm text-emerald-500">Username is available</p>
        </div>
    ),
};

export const Disabled: Story = {
    render: () => (
        <div className="w-[300px]">
            <InputWithAddon
                leadingIcon={<Lock className="h-4 w-4" />}
                placeholder="Cannot edit"
                disabled
            />
        </div>
    ),
};

// ============================================================================
// Currency Input Stories
// ============================================================================

export const CurrencyDefault: Story = {
    render: () => {
        const [value, setValue] = useState(1234);
        return (
            <div className="w-[200px] space-y-2">
                <CurrencyInput
                    currency="USD"
                    value={value}
                    onValueChange={setValue}
                />
                <p className="text-xs text-muted-foreground">Value (cents): {value}</p>
            </div>
        );
    },
};

export const CurrencyEUR: Story = {
    render: () => {
        const [value, setValue] = useState(5000);
        return (
            <div className="w-[200px]">
                <CurrencyInput
                    currency="EUR"
                    value={value}
                    onValueChange={setValue}
                />
            </div>
        );
    },
};

export const CurrencyGBP: Story = {
    render: () => {
        const [value, setValue] = useState(9999);
        return (
            <div className="w-[200px]">
                <CurrencyInput
                    currency="GBP"
                    value={value}
                    onValueChange={setValue}
                />
            </div>
        );
    },
};

// ============================================================================
// Character Count Input Stories
// ============================================================================

export const CharacterCountDefault: Story = {
    render: () => {
        const [value, setValue] = useState('');
        return (
            <div className="w-[300px]">
                <CharacterCountInput
                    maxLength={100}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder="Enter description (100 chars max)"
                />
            </div>
        );
    },
};

export const CharacterCountNearLimit: Story = {
    render: () => (
        <div className="w-[300px]">
            <CharacterCountInput
                maxLength={50}
                value="This is a message that is getting close to limit"
                placeholder="Enter text"
            />
        </div>
    ),
};

export const CharacterCountAtLimit: Story = {
    render: () => (
        <div className="w-[300px]">
            <CharacterCountInput
                maxLength={20}
                value="Exactly 20 characte"
                placeholder="Enter text"
            />
        </div>
    ),
};

export const CharacterCountShowOnFocus: Story = {
    render: () => (
        <div className="w-[300px]">
            <CharacterCountInput
                maxLength={100}
                showOnFocus
                placeholder="Count shows on focus"
            />
        </div>
    ),
};

// ============================================================================
// All Variants
// ============================================================================

export const AllVariants: Story = {
    render: () => (
        <div className="w-[400px] space-y-6">
            <div className="space-y-2">
                <label className="text-sm font-medium">Email</label>
                <InputWithAddon
                    leadingIcon={<Mail className="h-4 w-4" />}
                    placeholder="you@example.com"
                    type="email"
                />
            </div>

            <div className="space-y-2">
                <label className="text-sm font-medium">Website</label>
                <InputWithAddon
                    leadingAddon="https://"
                    placeholder="example.com"
                />
            </div>

            <div className="space-y-2">
                <label className="text-sm font-medium">Price</label>
                <CurrencyInput
                    currency="USD"
                    value={2499}
                    onValueChange={() => { }}
                />
            </div>

            <div className="space-y-2">
                <label className="text-sm font-medium">Bio</label>
                <CharacterCountInput
                    maxLength={160}
                    placeholder="Write a short bio..."
                />
            </div>
        </div>
    ),
};
