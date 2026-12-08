import type { Meta, StoryObj } from '@storybook/angular-vite';
import { lentilSaladRecipe } from '../../../../../src/storybook/import-fixtures';
import { importScreenDecorators } from '../../../../../src/storybook/import-stories';
import { DraftPreview } from './draft-preview';

/** Story names are the design board's labels; the hill-climb scorer matches on them. */
const meta: Meta<DraftPreview> = {
  title: 'Import/Preview',
  component: DraftPreview,
  decorators: importScreenDecorators,
};
export default meta;

type Story = StoryObj<DraftPreview>;

export const Preview: Story = {
  name: '3 · Preview',
  args: { recipe: lentilSaladRecipe },
};

/** Not a board state: Publish is off, and the bar says what is still missing. */
export const PreviewBlocked: Story = {
  name: 'Preview · Publish off',
  args: {
    recipe: lentilSaladRecipe,
    canPublish: false,
    blockedReason: 'Confirm 1 ingredient · Add total time',
  },
};
