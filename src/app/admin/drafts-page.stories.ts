import {
  applicationConfig,
  componentWrapperDecorator,
  moduleMetadata,
  type Meta,
  type StoryObj,
} from '@storybook/angular-vite';
import { expect, within } from 'storybook/test';
import { AuthService } from '../auth/auth.service';
import { DraftStore } from '../drafts/draft-store';
import { DraftSummary } from '../drafts/draft.model';
import { storyRouter } from '../../storybook/router';
import { draftList, storyToday } from '../../storybook/import-fixtures';
import { ThemeToggle } from '../theme-toggle/theme-toggle';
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

const withDrafts = (drafts: DraftSummary[]) =>
  applicationConfig({
    providers: [
      storyRouter(),
      { provide: DraftStore, useValue: storeWith(drafts) },
      { provide: AuthService, useValue: fakeAuth },
    ],
  });

/**
 * The `/admin` page around the drafts list: where Sign out sits, beside the app's theme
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
    await expect(canvas.getByRole('button', { name: 'Sign out' })).toBeVisible();
  },
};

export const NoDraftsWithSignOut: Story = {
  name: 'No drafts, with sign out',
  decorators: [withDrafts([])],
};
