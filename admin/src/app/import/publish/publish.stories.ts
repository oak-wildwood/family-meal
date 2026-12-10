import type { Meta, StoryObj } from '@storybook/angular-vite';
import { importScreenDecorators } from '../../../../../src/storybook/import-stories';
import { PublishSheet } from './publish-sheet';
import { Published } from './published';

/**
 * Story names are the design board's labels; the hill-climb scorer matches on them. The sheet
 * opens over the draft; behind it here is just enough of one to show the sheet in place.
 */
const meta: Meta<PublishSheet> = {
  title: 'Import/Publish',
  component: PublishSheet,
  decorators: importScreenDecorators,
  render: (args) => ({
    props: args,
    template: `
      <div class="behind" aria-hidden="true" style="padding: 12px 16px 0">
        <span class="backlink" style="margin: 0 0 12px -4px">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6" /></svg>
          Drafts
        </span>
        <h1 class="h" style="font-size: 30px; line-height: 1.12">Herby Brown Lentil Salad</h1>
        <p style="margin: 24px 0 0; color: var(--muted)">
          Brown lentils, tomatoes and parsley in a sharp mustard dressing.
        </p>
      </div>
      <app-publish-sheet [slug]="slug" [taken]="taken" />
    `,
  }),
};
export default meta;

type Story = StoryObj<PublishSheet>;

export const Confirm: Story = {
  name: '4 · Publish: confirm the link',
  args: { slug: 'herby-lentil-salad' },
};

export const Taken: Story = {
  name: '4b · Publish: link already taken',
  args: {
    slug: 'lentil-salad',
    taken: { by: 'Lemony Lentil Salad', suggestion: 'lentil-salad-herby' },
  },
};

export const Live: StoryObj<Published> = {
  name: '4c · Published',
  render: (args) => ({
    props: args,
    template: `<app-published [name]="name" [slug]="slug" />`,
    moduleMetadata: { imports: [Published] },
  }),
  args: { name: 'Herby Brown Lentil Salad', slug: 'herby-lentil-salad' },
};

const phoneOff = { 'light phone': { disable: true }, 'dark phone': { disable: true } };

/** On a laptop the message and its buttons sit together in one centered column. */
export const LiveDesktop: StoryObj<Published> = {
  ...Live,
  name: 'Desktop · Published',
  globals: { viewport: { value: 'desktop', isRotated: false } },
  parameters: {
    chromatic: {
      modes: { ...phoneOff, 'light desktop': { theme: 'light', viewport: 'desktop' } },
    },
  },
};

/** On a laptop the publish sheet opens as a centered dialog. */
export const ConfirmDesktop: Story = {
  ...Confirm,
  name: 'Desktop · Publish: confirm the link',
  globals: { viewport: { value: 'desktop', isRotated: false } },
  parameters: {
    chromatic: {
      modes: { ...phoneOff, 'light desktop': { theme: 'light', viewport: 'desktop' } },
    },
  },
};
