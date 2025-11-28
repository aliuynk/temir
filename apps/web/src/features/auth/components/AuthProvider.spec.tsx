import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from './AuthProvider';

// Mock ClerkProvider since we don't want to test Clerk's internals
import { vi } from 'vitest';

vi.mock('@clerk/nextjs', () => ({
    ClerkProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

describe('AuthProvider', () => {
    it('renders children correctly', () => {
        render(
            <AuthProvider>
                <div data-testid="child">Child Content</div>
            </AuthProvider>
        );

        expect(screen.getByTestId('child')).toBeInTheDocument();
        expect(screen.getByText('Child Content')).toBeInTheDocument();
    });
});
