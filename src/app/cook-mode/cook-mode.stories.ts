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
