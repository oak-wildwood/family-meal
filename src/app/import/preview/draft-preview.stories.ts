import type { Meta, StoryObj } from '@storybook/angular-vite';
import { lentilSaladRecipe } from '../../../storybook/import-fixtures';
import { importScreenDecorators } from '../../../storybook/import-stories';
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
