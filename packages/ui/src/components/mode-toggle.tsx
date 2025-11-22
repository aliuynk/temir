'use client';

import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import { ThemeSwitcher } from './theme-switcher';

export function ModeToggle() {
    const { setTheme, theme } = useTheme();
    const [mounted, setMounted] = useState(false);

    // Avoid hydration mismatch
    useEffect(() => {
        setMounted(true);
    }, []);

    if (!mounted) {
        return <div className="h-9 w-24 rounded-full border bg-background opacity-0" />;
    }

    return <ThemeSwitcher theme={theme} setTheme={setTheme} />;
}
