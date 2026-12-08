import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular-vite';
import {
  STORY_NOW,
  kitchenProviders,
  storyKitchen,
} from '../../../../src/storybook/kitchen-fixtures';
import { storyRouter } from '../../../../src/storybook/router';
import { HistoryPage } from './history-page';

/** History (design screen 5): cooked meals in relative groups, no dates. */
const meta: Meta<HistoryPage> = {
  title: 'Household/History',
  component: HistoryPage,
  args: { now: STORY_NOW },
};
export default meta;
type Story = StoryObj<HistoryPage>;

export const Groups: Story = {
  decorators: [
    applicationConfig({ providers: [storyRouter(), ...kitchenProviders(storyKitchen)] }),
  ],
};

export const AsMember: Story = {
  decorators: [
    applicationConfig({
      providers: [storyRouter(), ...kitchenProviders(storyKitchen, { role: 'member' })],
    }),
  ],
};
