import {
  applicationConfig,
  componentWrapperDecorator,
  moduleMetadata,
} from '@storybook/angular-vite';
import { ThemeToggle } from '@shared/theme-toggle/theme-toggle';
import { storyRouter } from './router';

/**
 * Decorators for the import and refine screens' stories (#61): a router so links render, and
 * the app's theme toggle, which app.html puts fixed in the corner of every page.
 */
export const importScreenDecorators = [
  applicationConfig({ providers: [storyRouter()] }),
  moduleMetadata({ imports: [ThemeToggle] }),
  componentWrapperDecorator((story) => `<app-theme-toggle />${story}`),
];
