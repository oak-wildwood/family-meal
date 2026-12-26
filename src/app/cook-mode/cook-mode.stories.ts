import { storyRouter } from '../../storybook/router';
import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular-vite';
import { userEvent, within } from 'storybook/test';
import { grainBowl, lentilSoup, toast } from '../../storybook/fixtures';
import { CookMode } from './cook-mode';

const meta: Meta<CookMode> = {
  title: 'Pages/Cook mode',
  component: CookMode,
  decorators: [applicationConfig({ providers: [storyRouter()] })],
};
export default meta;

type Story = StoryObj<CookMode>;

/** The first step, with the ingredients it uses and a timer offered. */
export const FirstStep: Story = { args: { recipe: lentilSoup } };

/** A step with a title above its text, under a long recipe name that wraps. */
export const StepWithTitle: Story = { args: { recipe: grainBowl } };

/** A step that names no ingredient: only the All ingredients link shows. */
export const StepWithoutIngredients: Story = {
  args: {
    recipe: { ...toast, steps: [{ text: 'Heat a grill pan until very hot.' }, ...toast.steps] },
  },
};

/** The full ingredient list, opened from the All ingredients link. */
export const AllIngredients: Story = {
  args: { recipe: grainBowl },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'All ingredients' }));
  },
};

/** The same ingredient in two groups: each line carries its group so the amounts can't mix up. */
export const SameIngredientInTwoGroups: Story = {
  args: {
    recipe: {
      ...toast,
      ingredients: [
        { qty: 2, unit: 'tablespoons', item: 'olive oil', group: 'For the toast' },
        { qty: 4, item: 'slices crusty bread', group: 'For the toast' },
        { qty: 1, unit: 'teaspoon', item: 'olive oil', group: 'To finish' },
      ],
      steps: [{ text: 'Brush the bread with the olive oil and toast until golden.' }],
    },
  },
};

/** Tapping the right of the step text pages forward, with no text selected. */
export const TappedForward: Story = {
  args: { recipe: lentilSoup },
  play: async ({ canvasElement }) => {
    const text = canvasElement.querySelector<HTMLElement>('.text')!;
    const { right, top } = text.getBoundingClientRect();
    await userEvent.pointer({
      keys: '[MouseLeft]',
      target: text,
      coords: { clientX: right - 8, clientY: top + 8 },
    });
  },
};

/** A timer counting down, read from the time in the step's own words. */
export const TimerRunning: Story = {
  args: {
    recipe: {
      ...toast,
      steps: [
        { title: 'Start the rice', text: 'Seal and cook on high pressure for 1 1/2 hours.' },
        ...toast.steps,
      ],
    },
  },
  // The clock moves, so a snapshot would differ on every run.
  parameters: { chromatic: { disableSnapshot: true } },
  // Timers outlive the page, so start without the last run's.
  beforeEach: () => localStorage.clear(),
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Start' }));
  },
};

/** Instructions longer than the screen: the timer waits in the bottom bar until it's in view. */
export const LongStepDocksTimer: Story = {
  args: {
    recipe: {
      ...toast,
      steps: [
        {
          title: 'Build the sauce',
          text: 'Melt the butter over medium heat until it foams. Whisk in the flour and keep whisking until it smells nutty. Pour in the milk a splash at a time, whisking out the lumps before adding more. Scrape the corners of the pan as you go. Once it is smooth, add the bay leaf, a little nutmeg and a good pinch of salt. Lower the heat and simmer, stirring often, until it coats the back of a spoon, about 12 minutes. Fish out the bay leaf before serving.',
        },
        ...toast.steps,
      ],
    },
  },
};
