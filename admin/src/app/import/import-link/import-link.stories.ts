import type { Meta, StoryObj } from '@storybook/angular-vite';
import {
  lentilSaladDraft,
  publishedDal,
  publishedLentilSalad,
  sharedLink,
} from '../../../../../src/storybook/import-fixtures';
import { importScreenDecorators } from '../../../../../src/storybook/import-stories';
import { ImportLink } from './import-link';

/** Story names are the design board's labels; the hill-climb scorer matches on them. */
const meta: Meta<ImportLink> = {
  title: 'Import/Import a link',
  component: ImportLink,
  decorators: importScreenDecorators,
};
export default meta;

type Story = StoryObj<ImportLink>;

export const Shared: Story = {
  name: '1 · Arriving from the share sheet',
  args: { state: { kind: 'shared', ...sharedLink } },
};

export const NothingShared: Story = {
  name: '2 · Arriving with nothing shared',
  args: { state: { kind: 'empty' } },
};

export const Importing: Story = {
  name: '3 · Importing',
  args: { state: { kind: 'importing', ...sharedLink, stage: 1 } },
};

export const NoRecipe: Story = {
  name: '4 · Failed: no recipe on the page',
  args: { state: { kind: 'no-recipe', url: 'https://example.com/blog/summer-salads' } },
};

export const NoRecipeClaudeCard: Story = {
  name: '4 · Failed: a Claude card link',
  args: { state: { kind: 'no-recipe', url: 'https://claude.ai/public/artifacts/abc' } },
};

export const Blocked: Story = {
  name: "5 · Failed: blocked or didn't load",
  args: {
    state: {
      kind: 'blocked',
      url: sharedLink.url,
      detail: 'The site answered 403 Forbidden after 4 seconds.',
    },
  },
};

export const OwnRecipe: Story = {
  name: '6 · Link is already a Family Meal recipe',
  args: { state: { kind: 'own-recipe', recipe: publishedDal } },
};

export const DraftExists: Story = {
  name: '7 · Source already imported (draft)',
  args: { state: { kind: 'draft-exists', draft: lentilSaladDraft } },
};

export const PublishedExists: Story = {
  name: '8 · Source already imported (published)',
  args: { state: { kind: 'published-exists', recipe: publishedLentilSalad } },
};
