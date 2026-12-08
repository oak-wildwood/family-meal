import {
  HttpInterceptorFn,
  HttpResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular-vite';
import { of } from 'rxjs';
import { expect, userEvent, within } from 'storybook/test';
import { AuthService } from '@shared/auth/auth.service';
import { failWith, neverRespond, storySupabaseConfig } from '../../../../src/storybook/http';
import { storyRouter } from '../../../../src/storybook/router';
import { HouseholdPage } from './household-page';

// Invented people and addresses.
const ADMIN = {
  user_id: 'me',
  email: 'admin@example.test',
  role: 'admin',
  joined_at: '2026-12-01',
};
const MEMBER = {
  user_id: 'pal',
  email: 'a-rather-long-address-for-wrapping@example.test',
  role: 'member',
  joined_at: '2026-12-02',
};
const INVITE = { id: 'i1', email: 'friend@example.test', role: 'member', created_at: '2026-12-03' };

/** Answers each Supabase call the Household page makes. */
const household =
  (people: object[], invites: object[]): HttpInterceptorFn =>
  (req) => {
    if (req.url.endsWith('/rpc/household_people')) return of(new HttpResponse({ body: people }));
    if (req.method === 'POST' && req.url.includes('/household_invites'))
      return of(
        new HttpResponse({
          body: [{ id: 'new', ...(req.body as object), created_at: '2026-12-07' }],
        }),
      );
    if (req.url.includes('/household_invites')) return of(new HttpResponse({ body: invites }));
    return of(new HttpResponse({ body: [{ user_id: 'pal' }] }));
  };

const withHttp = (interceptor: HttpInterceptorFn) =>
  applicationConfig({ providers: [provideHttpClient(withInterceptors([interceptor]))] });

const meta: Meta<HouseholdPage> = {
  title: 'Pages/Household',
  component: HouseholdPage,
  decorators: [
    applicationConfig({
      providers: [
        storyRouter(),
        storySupabaseConfig,
        {
          provide: AuthService,
          useValue: {
            session: () => ({ userId: 'me' }),
            headers: async () => ({ apikey: 'k', Authorization: 'Bearer story' }),
          },
        },
      ],
    }),
  ],
};
export default meta;

type Story = StoryObj<HouseholdPage>;

/** The admin, a member and an open invite. */
export const Default: Story = { decorators: [withHttp(household([ADMIN, MEMBER], [INVITE]))] };

/** Just the admin, nobody invited yet. */
export const JustYou: Story = { decorators: [withHttp(household([ADMIN], []))] };

/** After adding an invite: the note says where to send the email. */
export const InviteAdded: Story = {
  decorators: [withHttp(household([ADMIN], []))],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(await canvas.findByLabelText('Email'), 'new-friend@example.test');
    await userEvent.click(canvas.getByRole('button', { name: 'Add invite' }));
    await expect(await canvas.findByRole('status')).toHaveTextContent('Invite user');
  },
};

/** The second tap on Remove is waiting. */
export const ConfirmRemove: Story = {
  decorators: [withHttp(household([ADMIN, MEMBER], []))],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Remove' }));
    await expect(canvas.getByRole('button', { name: 'Tap to remove' })).toBeVisible();
  },
};

export const Loading: Story = { decorators: [withHttp(neverRespond)] };

/** The database is unreachable. */
export const LoadFailed: Story = { decorators: [withHttp(failWith(503))] };
