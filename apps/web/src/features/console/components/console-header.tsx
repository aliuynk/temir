'use client';

import { Button, ModeToggle } from '@ac/ui';
import { UserButton } from '@clerk/nextjs';
import { Bell, Search } from 'lucide-react';

export function ConsoleHeader() {
    return (
        <header className="sticky top-0 z-30 flex h-14 items-center gap-4 border-b bg-background px-6">
            <div className="flex flex-1 items-center gap-4">
                <Button variant="outline" size="sm" className="w-full max-w-sm justify-start text-muted-foreground">
                    <Search className="mr-2 h-4 w-4" />
                    Search...
                </Button>
            </div>
            <div className="flex items-center gap-4">
                <ModeToggle />
                <Button variant="ghost" size="icon" className="relative">
                    <Bell className="h-5 w-5" />
                    <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-red-600" />
                </Button>
                <UserButton />
            </div>
        </header>
    );
}
