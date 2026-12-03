import { defineConfig } from 'vitest/config';

// Node by default; DOM tests opt in with `// @vitest-environment jsdom`.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    testTimeout: 60000,
    // Worker threads, not one child process per test file: on this machine starting and stopping node
    // processes is slow (0.6 s to 12 s each), which made the forks pool hit its teardown timeout
    // ("Timeout terminating forks worker") and take 40 to 65 s. Threads finish the suite in about 10 s.
    pool: 'threads',
  },
});
