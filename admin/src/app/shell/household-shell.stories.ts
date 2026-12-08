import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular-vite';
import { kitchenProviders, storyKitchen } from '../../../../src/storybook/kitchen-fixtures';
import { storyRouter } from '../../../../src/storybook/router';
import { HouseholdShell } from './household-shell';

/** The household app's frame: the tab bar on a phone, the side rail from 900px. */
const meta: Meta<HouseholdShell> = {
  title: 'Household/Shell',
  component: HouseholdShell,
  decorators: [
    applicationConfig({ providers: [storyRouter(), ...kitchenProviders(storyKitchen)] }),
  ],
};
export default meta;
type Story = StoryObj<HouseholdShell>;

export const TabBar: Story = {};

export const SideRail: Story = { globals: { viewport: { value: 'desktop', isRotated: false } } };
