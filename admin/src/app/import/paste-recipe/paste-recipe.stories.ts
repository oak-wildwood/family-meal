import type { Meta, StoryObj } from '@storybook/angular-vite';
import { pastedText } from '../../../../../src/storybook/import-fixtures';
import { importScreenDecorators } from '../../../../../src/storybook/import-stories';
import { PasteRecipe } from './paste-recipe';

/** Story names are the design board's labels; the hill-climb scorer matches on them. */
const meta: Meta<PasteRecipe> = {
  title: 'Import/Paste the recipe text',
  component: PasteRecipe,
  decorators: importScreenDecorators,
};
export default meta;

type Story = StoryObj<PasteRecipe>;

export const Pasted: Story = {
  name: '9 · Paste the recipe text',
  args: { text: pastedText, source: 'example.com/blog/summer-salads' },
};

export const Empty: Story = { args: {} };
