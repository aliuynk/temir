'use client';

import { Laptop, Moon, Sun } from 'lucide-react';
import { cn } from '../utils';
import { Button } from './ui/button';

export type Theme = 'light' | 'dark' | 'system';

interface ThemeSwitcherProps {
    theme?: string;
    setTheme: (theme: string) => void;
    className?: string;
}

export function ThemeSwitcher({ theme, setTheme, className }: ThemeSwitcherProps) {
    return (
        <div className={cn("flex items-center gap-1 rounded-full border bg-background p-1", className)}>
            <Button
                variant="ghost"
                size="icon"
                className={cn(
                    "h-7 w-7 rounded-full",
                    theme === 'light' ? 'bg-muted text-foreground' : 'text-muted-foreground'
                )}
                onClick={() => setTheme('light')}
            >
                <Sun className="h-4 w-4" />
                <span className="sr-only">Light</span>
            </Button>
            <Button
                variant="ghost"
                size="icon"
                className={cn(
                    "h-7 w-7 rounded-full",
                    theme === 'system' ? 'bg-muted text-foreground' : 'text-muted-foreground'
                )}
                onClick={() => setTheme('system')}
            >
                <Laptop className="h-4 w-4" />
                <span className="sr-only">System</span>
            </Button>
            <Button
                variant="ghost"
                size="icon"
                className={cn(
                    "h-7 w-7 rounded-full",
                    theme === 'dark' ? 'bg-muted text-foreground' : 'text-muted-foreground'
                )}
                onClick={() => setTheme('dark')}
            >
                <Moon className="h-4 w-4" />
                <span className="sr-only">Dark</span>
            </Button>
        </div>
    );
}
