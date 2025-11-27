module.exports = {
    moduleFileExtensions: ['js', 'json', 'ts'],
    rootDir: 'src',
    testRegex: '.*\\.spec\\.ts$',
    transform: {
        '^.+\\.(t|j)s$': 'ts-jest',
    },
    collectCoverageFrom: ['**/*.(t|j)s'],
    coverageDirectory: '../coverage',
    testEnvironment: 'node',
    // Transform workspace packages that export ESM
    transformIgnorePatterns: [
        'node_modules/(?!(@ac)/)',
    ],
    moduleNameMapper: {
        '^@ac/schemas$': '<rootDir>/../../../packages/schemas/src/index.ts',
        '^@ac/temporal-contracts$': '<rootDir>/../../../packages/temporal-contracts/src/index.ts',
        '^@ac/types$': '<rootDir>/../../../packages/types/src/index.ts',
    },
};
