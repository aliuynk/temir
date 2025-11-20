'use client';

import { ThemeSwitcher } from '@ac/ui';
import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';

export function ThemeToggle() {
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
