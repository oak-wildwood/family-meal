import { storyRouter } from '../../../storybook/router';
import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular-vite';
import { grainBowl, lentilSoup, toast } from '../../../storybook/fixtures';
import { RecipePage } from './recipe-page';

const meta: Meta<RecipePage> = {
  title: 'Pages/Recipe page',
  component: RecipePage,
  decorators: [applicationConfig({ providers: [storyRouter()] })],
};
export default meta;

type Story = StoryObj<RecipePage>;

export const Default: Story = { args: { recipe: lentilSoup } };

/** Ingredient groups ("For the dressing"), step titles and a long name that wraps. */
export const GroupsAndStepTitles: Story = { args: { recipe: grainBowl } };

/** No category, tags, notes or source. */
export const Minimal: Story = { args: { recipe: toast } };
