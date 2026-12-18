import type { Meta, StoryObj } from '@storybook/angular-vite';
import {
  amountsDraft,
  amountsProgress,
  knownTags,
  openedDraft,
  openedProgress,
  pantryNames,
  readyDraft,
  readyProgress,
  reviewDraft,
  reviewProgress,
} from '../../../../../src/storybook/import-review-fixtures';
import { importScreenDecorators } from '../../../../../src/storybook/import-stories';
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

/** A step asks for more than the list has: a reminder on the summary and under the step. */
export const StepAmounts: Story = {
  name: 'Step asks for more than the list',
  args: { draft: amountsDraft, progress: amountsProgress },
};

export const StepAmountsAtStep: Story = {
  name: 'Step asks for more than the list: at the step',
  args: { draft: amountsDraft, progress: amountsProgress, section: 'steps' },
};

/** Not on a board: Add ingredient opens the sheet on a blank line. */
export const AddLine: Story = {
  name: 'Ingredients: add a line',
  args: { section: 'ingredients', editing: reviewDraft.content.ingredients.length },
};

/** Not on a board: a line that scales but never drops below a floor. */
export const ScaleRuleMin: Story = {
  name: 'Ingredients: a line with a minimum when scaled',
  args: {
    section: 'ingredients',
    editing: 2,
    draft: {
      ...reviewDraft,
      content: {
        ...reviewDraft.content,
        ingredients: reviewDraft.content.ingredients.map((l, i) =>
          i === 2 ? { ...l, scale: { min: 0.5 } } : l,
        ),
      },
    },
  },
};

/** Not on a board: the recipe is made in a 3 qt pressure cooker, for scaling notes. */
export const MadeInPot: Story = {
  name: 'Details: made in a pressure cooker',
  args: {
    section: 'details',
    draft: {
      ...reviewDraft,
      content: { ...reviewDraft.content, vessel: { kind: 'pressure-cooker', quarts: 3 } },
    },
  },
};

/** Not on a board: the photo the import copied from the recipe's page. */
export const PhotoFromSite: Story = {
  name: 'Details: photo copied from the recipe page',
  args: {
    section: 'details',
    draft: { ...reviewDraft, content: { ...reviewDraft.content, imagePath: 'imports/test.jpg' } },
    photoUrl:
      'data:image/svg+xml,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="4" height="4" fill="#c8a165"/><circle cx="2" cy="2" r="1.2" fill="#7a4b2a"/></svg>',
      ),
  },
};

/** Wide stories skip the project's phone modes, so each costs one snapshot (AGENTS.md). */
const phoneOff = { 'light phone': { disable: true }, 'dark phone': { disable: true } };

/** Desktop: Preview and Publish in the header row, the summary as an outline on the left. */
export const Desktop: Story = {
  name: 'Desktop · outline beside the draft',
  globals: { viewport: { value: 'desktop', isRotated: false } },
  parameters: {
    chromatic: {
      modes: { ...phoneOff, 'light desktop': { theme: 'light', viewport: 'desktop' } },
    },
  },
};
