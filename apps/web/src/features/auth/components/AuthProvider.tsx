import { ClerkProvider } from '@clerk/nextjs';
import { ReactNode } from 'react';

interface AuthProviderProps {
    children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
    return (
        <ClerkProvider>
            {children}
        </ClerkProvider>
    );
}
