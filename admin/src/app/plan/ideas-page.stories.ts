import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  STORY_NOW,
  kitchenProviders,
  storyKitchen,
} from '../../../../src/storybook/kitchen-fixtures';
import { storyRouter } from '../../../../src/storybook/router';
import { IdeasPage } from './ideas-page';

/** Ideas (design screen 3): the shelf, go-tos, filters and search, at phone width. */
const meta: Meta<IdeasPage> = {
  title: 'Household/Ideas',
  component: IdeasPage,
  args: { now: STORY_NOW },
  decorators: [
    applicationConfig({ providers: [storyRouter(), ...kitchenProviders(storyKitchen)] }),
  ],
};
export default meta;
type Story = StoryObj<IdeasPage>;

export const Shelf: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Lentil soup')).toBeVisible();
    await expect(canvas.getByText('Pizza night')).toBeVisible();
  },
};

/** "Not had in a while": the longest-ago first. */
export const NotHadInAWhile: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Not had in a while' }));
  },
};

/** Searching every recipe, on the shelf or not. */
export const Search: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(await canvas.findByPlaceholderText('Search all recipes'), 'chicken');
    await expect(await canvas.findByText('Chicken fried rice')).toBeVisible();
  },
};

/** Making a go-to: a name, a note and what it needs. */
export const NewGoTo: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'New quick meal' }));
    await expect(await canvas.findByPlaceholderText('Name, like Pizza night')).toBeVisible();
  },
};
