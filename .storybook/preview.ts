import type { Decorator, Preview } from '@storybook/angular-vite';

/**
 * Every story renders with the app's real tokens (src/styles.css, from the angular.json build
 * target) at phone width, in the theme picked in the toolbar. "auto" follows the OS setting,
 * like the site does when nothing is saved.
 */
const withTheme: Decorator = (story, context) => {
  const theme = context.globals['theme'] as 'auto' | 'light' | 'dark';
  const root = document.documentElement;
  if (theme === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
  return story();
};

const preview: Preview = {
  decorators: [withTheme],
  globalTypes: {
    theme: {
      description: 'Color theme',
      toolbar: {
        title: 'Theme',
        icon: 'mirror',
        items: [
          { value: 'auto', title: 'Follow system' },
          { value: 'light', title: 'Light' },
          { value: 'dark', title: 'Dark' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: {
    theme: 'light',
    viewport: { value: 'phone', isRotated: false },
  },
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        // AGENTS.md: every screen must work at 360px wide.
        phone: { name: 'Phone (360)', styles: { width: '360px', height: '780px' }, type: 'mobile' },
        tablet: {
          name: 'Tablet (768)',
          styles: { width: '768px', height: '1024px' },
          type: 'tablet',
        },
        desktop: {
          name: 'Desktop (1280)',
          styles: { width: '1280px', height: '900px' },
          type: 'desktop',
        },
      },
    },
    // Snapshots Chromatic takes of every story. Phone only, light and dark, to keep the
    // snapshot count (and the free plan's monthly cap) down. Add desktop here when needed.
    chromatic: {
      modes: {
        'light phone': { theme: 'light', viewport: 'phone' },
        'dark phone': { theme: 'dark', viewport: 'phone' },
      },
    },
    a11y: {
      // 'todo' shows violations in the a11y panel without failing anything.
      test: 'todo',
    },
  },
};

export default preview;
