import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    plugins: [react()],
    test: {
        environment: 'jsdom',
        globals: true,
        setupFiles: ['./vitest.setup.ts'],
        exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
        alias: {
            '@': path.resolve(__dirname, './src'),
            '@ac/ui': path.resolve(__dirname, '../../packages/ui/src'),
        },
    },
});
