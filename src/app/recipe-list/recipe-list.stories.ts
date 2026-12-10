import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { storyRouter } from '../../storybook/router';
import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular-vite';
import { summaryRows } from '../../storybook/fixtures';
import { failWith, neverRespond, respondWith, storySupabaseConfig } from '../../storybook/http';
import { AuthService } from '@shared/auth/auth.service';
import { RecipeList } from './recipe-list';

const meta: Meta<RecipeList> = {
  title: 'Pages/Home',
  component: RecipeList,
};
export default meta;

type Story = StoryObj<RecipeList>;

const withHttp = (interceptor: Parameters<typeof withInterceptors>[0][number]) =>
  applicationConfig({
    providers: [
      storyRouter(),
      provideHttpClient(withInterceptors([interceptor])),
      storySupabaseConfig,
    ],
  });

export const Default: Story = { decorators: [withHttp(respondWith(summaryRows))] };

/** `?tag=vegetarian`: the chip is selected and the list is filtered. */
export const FilteredByTag: Story = {
  args: { tag: 'vegetarian' },
  decorators: [withHttp(respondWith(summaryRows))],
};

export const NoRecipes: Story = { decorators: [withHttp(respondWith([]))] };

export const Loading: Story = { decorators: [withHttp(neverRespond)] };

/** The database is unreachable. */
export const LoadFailed: Story = { decorators: [withHttp(failWith(503))] };

/** An admin is signed in, so an Add recipe button links to the import screen. */
export const SignedIn: Story = {
  decorators: [
    withHttp(respondWith(summaryRows)),
    applicationConfig({
      providers: [
        {
          provide: AuthService,
          useValue: { signedIn: () => true, role: () => 'admin', ensureRole: async () => 'admin' },
        },
      ],
    }),
  ],
};

/** Wide stories skip the project's phone modes, so each costs one snapshot (AGENTS.md). */
const phoneOff = { 'light phone': { disable: true }, 'dark phone': { disable: true } };

const admin = applicationConfig({
  providers: [
    {
      provide: AuthService,
      useValue: { signedIn: () => true, role: () => 'admin', ensureRole: async () => 'admin' },
    },
  ],
});

/** Desktop: search in the header, a Browse column of tags with counts, a three-column grid. */
export const Desktop: Story = {
  decorators: [withHttp(respondWith(summaryRows)), admin],
  globals: { viewport: { value: 'desktop', isRotated: false } },
  parameters: {
    chromatic: { modes: { ...phoneOff, 'light desktop': { theme: 'light', viewport: 'desktop' } } },
  },
};

/** Tablet: tag chips wrap above a two-column grid. */
export const Tablet: Story = {
  args: { tag: 'vegetarian' },
  decorators: [withHttp(respondWith(summaryRows)), admin],
  globals: { viewport: { value: 'tablet', isRotated: false } },
  parameters: {
    chromatic: { modes: { ...phoneOff, 'light tablet': { theme: 'light', viewport: 'tablet' } } },
  },
};
