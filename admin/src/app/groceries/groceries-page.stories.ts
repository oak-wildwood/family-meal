import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  emptyKitchen,
  kitchenProviders,
  storyKitchen,
} from '../../../../src/storybook/kitchen-fixtures';
import { storyRouter } from '../../../../src/storybook/router';
import { GroceriesPage } from './groceries-page';

/** The grocery list (design: "Groceries, phone" and "Groceries offline"), at phone width. */
const meta: Meta<GroceriesPage> = {
  title: 'Household/Groceries',
  component: GroceriesPage,
  decorators: [
    applicationConfig({ providers: [storyRouter(), ...kitchenProviders(storyKitchen)] }),
  ],
};
export default meta;
type Story = StoryObj<GroceriesPage>;

export const List: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Produce')).toBeVisible();
    await expect(canvas.getByText('Ticked')).toBeVisible();
  },
};

/** Ticking in the store: the line moves to Ticked. */
export const Ticking: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /^Milk/ }));
    await expect(canvas.getByRole('button', { name: /^Milk/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  },
};

/** No signal in the store: ticks wait on the phone. */
export const Offline: Story = {
  decorators: [applicationConfig({ providers: kitchenProviders(storyKitchen, { offline: true }) })],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(/You are offline/)).toBeVisible();
  },
};

/** Nothing planned and nothing low. */
export const NothingToBuy: Story = {
  decorators: [applicationConfig({ providers: kitchenProviders(emptyKitchen) })],
};
