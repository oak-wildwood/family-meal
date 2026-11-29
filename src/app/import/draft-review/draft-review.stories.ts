import type { Meta, StoryObj } from '@storybook/angular-vite';
import {
  knownTags,
  openedDraft,
  openedProgress,
  pantryNames,
  readyDraft,
  readyProgress,
  reviewDraft,
  reviewProgress,
} from '../../../storybook/import-review-fixtures';
import { importScreenDecorators } from '../../../storybook/import-stories';
import { DraftReview } from './draft-review';

/**
 * Story names are the design board's labels; the hill-climb scorer matches on them. The board
 * draws one long screen at different scroll positions; `section` opens it at each.
 */
const meta: Meta<DraftReview> = {
  title: 'Import/Draft review',
  component: DraftReview,
  decorators: importScreenDecorators,
  args: { draft: reviewDraft, progress: reviewProgress, pantryNames, knownTags },
};
export default meta;

type Story = StoryObj<DraftReview>;

export const Summary: Story = {
  name: 'A · Draft opens: summary first',
  args: { draft: openedDraft, progress: openedProgress },
};

export const Ingredients: Story = {
  name: 'B · Ingredients: guesses to confirm',
  args: { section: 'ingredients' },
};

export const ChangeMatch: Story = {
  name: 'C · Change a line and its pantry name',
  args: { section: 'ingredients', editing: 2 },
};

export const Steps: Story = {
  name: 'D · Steps: copied vs. your words',
  args: { section: 'steps' },
};

export const Details: Story = {
  name: 'E · Details: gaps to fill, fixed facts',
  args: { section: 'details' },
};

export const Ready: Story = {
  name: 'F · Everything done: ready to publish',
  args: { draft: readyDraft, progress: readyProgress },
};
