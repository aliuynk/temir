import { defineConfig } from 'orval';

export default defineConfig({
    api: {
        input: '../../openapi/openapi.yaml',
        output: {
            mode: 'split',
            target: 'src/generated/api.ts',
            schemas: 'src/generated/model',
            client: 'fetch',
            mock: false,
            override: {
                mutator: {
                    path: 'src/custom-fetch.ts',
                    name: 'customFetch',
                },
            },
        },
        hooks: {
            afterAllFilesWrite: 'prettier --write',
        },
    },
});
