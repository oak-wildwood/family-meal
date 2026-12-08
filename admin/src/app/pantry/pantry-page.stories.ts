import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  emptyKitchen,
  kitchenProviders,
  storyKitchen,
} from '../../../../src/storybook/kitchen-fixtures';
import { storyRouter } from '../../../../src/storybook/router';
import { PantryPage } from './pantry-page';

/** The pantry (design: "Pantry, phone" and "Empty pantry"), at phone width. */
const meta: Meta<PantryPage> = {
  title: 'Household/Pantry',
  component: PantryPage,
  decorators: [
    applicationConfig({ providers: [storyRouter(), ...kitchenProviders(storyKitchen)] }),
  ],
};
export default meta;
type Story = StoryObj<PantryPage>;

export const Stocked: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Salmon fillets')).toBeVisible();
    await expect(canvas.getAllByText('On the grocery list').length).toBeGreaterThan(0);
  },
};

/** The Low filter: what is running low, in every place. */
export const RunningLow: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Low' }));
    await expect(await canvas.findByText('Milk')).toBeVisible();
  },
};

/** Adding an item: suggestions from the household's names, and where it lives. */
export const Adding: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Add' }));
    await userEvent.type(canvas.getByPlaceholderText('Item, like frozen peas'), 'ch');
  },
};

/** Nothing tracked yet: start from the staples. */
export const Empty: Story = {
  decorators: [applicationConfig({ providers: kitchenProviders(emptyKitchen) })],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Eggs' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Rice' }));
    await expect(canvas.getByRole('button', { name: 'Add 2 items' })).toBeEnabled();
  },
};

/** A member sees and edits the pantry the same way. */
export const Member: Story = {
  decorators: [
    applicationConfig({ providers: kitchenProviders(storyKitchen, { role: 'member' }) }),
  ],
};
