import { defineConfig } from 'vitest/config'
import pyodideAssets from 'crypto-lab-hidden-bit/vite-pyodide';
import pythonKit from 'crypto-lab-hidden-bit/vite-python-kit';

export default defineConfig({
  worker: { format: 'es' as const },
  plugins: [
    pyodideAssets(),
    pythonKit({ directory: 'python', fileName: 'fold-gate-python-kit.zip', prefix: 'fold-gate-python-kit' }),
  ],
  base: '/crypto-lab-fold-gate/',
  build: { target: 'es2022' },
  test: {
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/{attack,commit,math,nifs,open,r1cs}/**/*.ts'],
      thresholds: {
        statements: 95,
        branches: 85,
        functions: 85,
        lines: 95,
      },
    },
  },
})