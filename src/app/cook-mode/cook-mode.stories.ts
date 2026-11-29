import { storyRouter } from '../../storybook/router';
import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular-vite';
import { grainBowl, lentilSoup } from '../../storybook/fixtures';
import { CookMode } from './cook-mode';

const meta: Meta<CookMode> = {
  title: 'Pages/Cook mode',
  component: CookMode,
  decorators: [applicationConfig({ providers: [storyRouter()] })],
};
export default meta;

type Story = StoryObj<CookMode>;

/** The first step, with a timer offered. */
export const FirstStep: Story = { args: { recipe: lentilSoup } };

/** A step with a title above its text. */
export const StepWithTitle: Story = { args: { recipe: grainBowl } };
