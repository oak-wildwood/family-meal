import {
  applicationConfig,
  componentWrapperDecorator,
  moduleMetadata,
  type Meta,
  type StoryObj,
} from '@storybook/angular-vite';
import { expect, userEvent, within } from 'storybook/test';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { AuthService } from '@shared/auth/auth.service';
import { summaryRows } from '../../../../src/storybook/fixtures';
import { respondWith, storySupabaseConfig } from '../../../../src/storybook/http';
import { DraftStore } from '../drafts/draft-store';
import { DraftSummary } from '@shared/drafts/draft.model';
import { storyRouter } from '../../../../src/storybook/router';
import { draftList, storyToday } from '../../../../src/storybook/import-fixtures';
import { ThemeToggle } from '@shared/theme-toggle/theme-toggle';
import { DraftsPage } from './drafts-page';

/**
 * The page dates its rows against the real clock, so the fixtures are shifted to keep
 * "imported yesterday" and the like the same on every snapshot.
 */
const asOfToday = (drafts: DraftSummary[]): DraftSummary[] => {
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(new Date()) - midnight(storyToday)) / 86_400_000);
  return drafts.map((d) => {
    const at = new Date(d.createdAt);
    at.setDate(at.getDate() + days);
    return { ...d, createdAt: at.toISOString() };
  });
};

/** A draft store that answers from the invented fixtures, never the network. */
const storeWith = (drafts: DraftSummary[]) => ({
  list: async () => asOfToday(drafts),
  delete: async () => null,
  restore: async () => undefined,
});

/** Signing out in a story goes nowhere. */
const fakeAuth = { signOut: async () => undefined };

const withStore = (store: unknown) =>
  applicationConfig({
    providers: [
      storyRouter(),
      // The published list (inside the tabs) reads the invented recipes, never the network.
      provideHttpClient(withInterceptors([respondWith(summaryRows)])),
      storySupabaseConfig,
      { provide: DraftStore, useValue: store },
      { provide: AuthService, useValue: fakeAuth },
    ],
  });

const withDrafts = (drafts: DraftSummary[]) => withStore(storeWith(drafts));

/**
 * The `/admin` page around the drafts list: where the Account chip sits, beside the app's theme
 * toggle (which app.html fixes in the corner of every page).
 */
const meta: Meta<DraftsPage> = {
  title: 'Pages/Drafts',
  component: DraftsPage,
  decorators: [
    moduleMetadata({ imports: [ThemeToggle] }),
    componentWrapperDecorator((story) => `<app-theme-toggle />${story}`),
  ],
};
export default meta;

type Story = StoryObj<DraftsPage>;

export const WithSignOut: Story = {
  name: 'Drafts, with sign out',
  decorators: [withDrafts(draftList)],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: 'Drafts' });
    await expect(canvas.getByRole('button', { name: 'Account' })).toBeVisible();
  },
};

export const NoDraftsWithSignOut: Story = {
  name: 'No drafts, with sign out',
  decorators: [withDrafts([])],
};

/** The list couldn't load: the notice starts below the Account chip, not under it. */
export const FailedWithSignOut: Story = {
  name: 'Drafts failed to load, with sign out',
  decorators: [
    withStore({
      list: async () => {
        throw new Error('offline');
      },
    }),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const notice = await canvas.findByRole('alert');
    const chip = canvas.getByRole('button', { name: 'Account' });
    await expect(notice.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      chip.getBoundingClientRect().bottom,
    );
  },
};

/** The Account sheet: Household and Sign out. */
export const AccountSheet: Story = {
  decorators: [withDrafts(draftList)],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Account' }));
    await expect(
      await within(document.body).findByRole('button', { name: 'Household' }),
    ).toBeVisible();
  },
};

/** Inside the household app's Recipes tab: the published recipes first, then the drafts tab. */
export const RecipesTab: Story = {
  name: 'Recipes tab, published',
  args: { embedded: true },
  decorators: [withDrafts(draftList)],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: `Edit ${summaryRows[0].name}` });
  },
};

export const RecipesTabDrafts: Story = {
  name: 'Recipes tab, drafts',
  args: { embedded: true },
  decorators: [withDrafts(draftList)],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /Drafts/ }));
    await canvas.findByRole('heading', { name: 'Drafts' });
  },
};

/** Desktop: the drafts in a left pane and the import form beside them. */
export const RecipesTabDesktop: Story = {
  name: 'Recipes tab, desktop with import',
  args: { embedded: true },
  decorators: [withDrafts(draftList)],
  globals: { viewport: { value: 'desktop', isRotated: false } },
  parameters: {
    chromatic: {
      modes: {
        'light phone': { disable: true },
        'dark phone': { disable: true },
        'light desktop': { theme: 'light', viewport: 'desktop' },
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /Drafts/ }));
    await canvas.findByRole('heading', { name: 'Import a recipe' });
  },
};
