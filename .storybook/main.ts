import { fileURLToPath } from 'node:url';
import type { StorybookConfig } from '@storybook/angular-vite';

const config: StorybookConfig = {
  stories: ['../src/**/*.stories.ts', '../admin/src/**/*.stories.ts'],
  addons: ['@chromatic-com/storybook', '@storybook/addon-a11y', '@storybook/addon-docs'],
  framework: '@storybook/angular-vite',
  core: { disableTelemetry: true },
  // The `@shared/*` path alias from tsconfig.json (ADR 0008), which Vite doesn't read.
  viteFinal: (vite) => ({
    ...vite,
    resolve: {
      ...vite.resolve,
      alias: [
        ...aliasList(vite.resolve?.alias),
        {
          find: /^@shared\//,
          replacement: fileURLToPath(new URL('../src/shared/', import.meta.url)),
        },
      ],
    },
  }),
};
export default config;

type Alias = { find: string | RegExp; replacement: string };

function aliasList(alias: unknown): Alias[] {
  if (!alias) return [];
  if (Array.isArray(alias)) return alias as Alias[];
  return Object.entries(alias as Record<string, string>).map(([find, replacement]) => ({
    find,
    replacement,
  }));
}
