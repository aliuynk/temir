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
  transformIgnorePatterns: ['node_modules/(?!(@ac)/)'],
  moduleNameMapper: {
    // Allow TS source to use ESM-style ".js" specifiers while still running in Jest/ts-jest.
    '^(\\.{1,2}/.*)\\.js$': '$1',
    '^@temir/schemas$': '<rootDir>/../../../packages/schemas/src/index.ts',
    '^@temir/protocol$': '<rootDir>/../../../packages/protocol/src/index.ts',
    '^@temir/temporal-contracts$': '<rootDir>/../../../packages/temporal-contracts/src/index.ts',
    '^@temir/types$': '<rootDir>/../../../packages/types/src/index.ts',
  },
};
