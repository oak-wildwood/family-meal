import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular-vite';
import { expect, userEvent, within } from 'storybook/test';
import { Kitchen } from '../kitchen/kitchen.model';
import { Role } from '@shared/auth/auth.service';
import {
  STORY_NOW,
  allCookedKitchen,
  emptyPlanKitchen,
  kitchenProviders,
  storyKitchen,
} from '../../../../src/storybook/kitchen-fixtures';
import { storyRouter } from '../../../../src/storybook/router';
import { PlanPage } from './plan-page';

const withKitchen = (kitchen: Kitchen, options: { role?: Role; offline?: boolean } = {}) =>
  applicationConfig({ providers: [storyRouter(), ...kitchenProviders(kitchen, options)] });

/** The Plan tab (design screens 1, 4 and 8), at phone width, with invented meals. */
const meta: Meta<PlanPage> = {
  title: 'Household/Plan',
  component: PlanPage,
  args: { now: STORY_NOW },
};
export default meta;
type Story = StoryObj<PlanPage>;

/** The queue: In the fridge, Up next with a pantry hint, leftovers and a go-to, then Cooked. */
export const Queue: Story = {
  decorators: [withKitchen(storyKitchen)],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Sheet-pan salmon')).toBeVisible();
    await expect(canvas.getByText(/dinners planned · 2 cooked · leftovers from 1/)).toBeVisible();
    await expect(canvas.getByRole('button', { name: /Needs lemons/ })).toBeVisible();
  },
};

/** What a member sees: the same plan with no reordering or adding (design screen 8). */
export const AsMember: Story = {
  decorators: [withKitchen(storyKitchen, { role: 'member' })],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('Sheet-pan salmon');
    await expect(canvas.queryByRole('button', { name: /Reorder/ })).toBeNull();
    await expect(canvas.queryByRole('button', { name: 'Add a meal' })).toBeNull();
  },
};

/** Nothing planned: a prompt to add, and what was cooked last time. */
export const Empty: Story = { decorators: [withKitchen(emptyPlanKitchen)] };

/** Every dinner cooked: start a new plan. */
export const AllCooked: Story = { decorators: [withKitchen(allCookedKitchen)] };

/** Offline: the saved plan, with a quiet note that changes wait on the phone. */
export const Offline: Story = { decorators: [withKitchen(storyKitchen, { offline: true })] };

/** A card's menu: open recipe, leftovers and lunch, move, back to Ideas, remove. */
export const CardMenu: Story = {
  decorators: [withKitchen(storyKitchen)],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Options for Spaghetti with meat sauce' }),
    );
    await expect(
      await within(document.body).findByRole('button', { name: 'Move back to Ideas' }),
    ).toBeVisible();
  },
};

const openSheet = async (canvasElement: HTMLElement) => {
  await userEvent.click(await within(canvasElement).findByRole('button', { name: 'Add a meal' }));
  return within(document.body);
};

const search = async (canvasElement: HTMLElement, text: string) => {
  const body = await openSheet(canvasElement);
  await userEvent.type(await body.findByPlaceholderText('Search recipes and quick meals'), text);
  return body;
};

/** Add a meal with an empty Ideas shelf: quick meals, then every recipe A to Z. */
export const AddMealEmptyShelf: Story = {
  decorators: [withKitchen({ ...storyKitchen, ideas: [] })],
  play: async ({ canvasElement }) => {
    const body = await openSheet(canvasElement);
    await expect(await body.findByRole('heading', { name: 'Recipes' })).toBeVisible();
    await expect(body.queryByRole('heading', { name: 'From Ideas' })).toBeNull();
  },
};

/** Add a meal with ideas on the shelf: From Ideas first, then quick meals, then more recipes. */
export const AddMealWithIdeas: Story = {
  decorators: [withKitchen(storyKitchen)],
  play: async ({ canvasElement }) => {
    const body = await openSheet(canvasElement);
    await expect(await body.findByRole('heading', { name: 'From Ideas' })).toBeVisible();
    await expect(await body.findByRole('heading', { name: 'More recipes' })).toBeVisible();
  },
};

/** A search with a match: the recipe, and the Add button below it. */
export const AddMealSearchMatch: Story = {
  decorators: [withKitchen(storyKitchen)],
  play: async ({ canvasElement }) => {
    const body = await search(canvasElement, 'chicken');
    const sheet = within(await body.findByRole('dialog'));
    await expect(
      await sheet.findByRole('button', { name: /Add again.*Chicken fried rice/ }),
    ).toBeVisible();
    await expect(
      await body.findByRole('button', { name: 'Add “chicken” as a quick meal' }),
    ).toBeVisible();
  },
};

/** A new name typed: nothing matches, so the button adds it as a quick meal. */
export const AddMealTypedName: Story = {
  decorators: [withKitchen(storyKitchen)],
  play: async ({ canvasElement }) => {
    const body = await search(canvasElement, 'Hot dogs');
    await expect(
      await body.findByRole('button', { name: 'Add “Hot dogs” as a quick meal' }),
    ).toBeVisible();
  },
};

/** A recipe already queued says On the plan, and offers Add again. */
export const AddMealOnThePlan: Story = {
  decorators: [withKitchen(storyKitchen)],
  play: async ({ canvasElement }) => {
    const body = await search(canvasElement, 'salmon');
    await expect(
      await within(await body.findByRole('dialog')).findByText('On the plan'),
    ).toBeVisible();
    await expect(await body.findByRole('button', { name: /Add again/ })).toBeVisible();
  },
};

/** The laptop planning workspace: the queue, Ideas, the pantry and Recently cooked. */
export const LaptopWorkspace: Story = {
  decorators: [withKitchen(storyKitchen)],
  args: { layout: 'wide' },
  globals: { viewport: { value: 'desktop', isRotated: false } },
  parameters: {
    chromatic: { modes: { 'light desktop': { theme: 'light', viewport: 'desktop' } } },
  },
};

/** Tablet width: the queue and one pane beside it. */
export const TabletSplit: Story = {
  decorators: [withKitchen(storyKitchen)],
  args: { layout: 'split' },
  globals: { viewport: { value: 'tablet', isRotated: false } },
  parameters: { chromatic: { modes: { 'light tablet': { theme: 'light', viewport: 'tablet' } } } },
};
