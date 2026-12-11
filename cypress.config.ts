import { defineConfig } from 'cypress';

export default defineConfig({
  e2e: {
    baseUrl: 'http://localhost:4000',
    specPattern: 'cypress/e2e/**/*.cy.ts',
    supportFile: 'cypress/support/e2e.ts',
    fixturesFolder: 'fixtures',
    video: false,
    retries: { runMode: 1, openMode: 0 },
    defaultCommandTimeout: 6000,
  },
  env: {
    // Valores por defecto del simulador (se pueden cambiar con PUT /__test/config)
    batchTtlMs: 2000,
    aiDelayMs: 300,
  },
});
