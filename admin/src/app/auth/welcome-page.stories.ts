import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular-vite';
import { storyRouter } from '../../../../src/storybook/router';
import { AuthService, SignInError } from '@shared/auth/auth.service';
import { INVITE_FRAGMENT, WelcomePage } from './welcome-page';

const auth = (overrides: Record<string, unknown>) =>
  applicationConfig({
    providers: [
      // An invented redirect: what Supabase sends after its invite link.
      {
        provide: INVITE_FRAGMENT,
        useValue: () => '#access_token=story&refresh_token=story&type=invite',
      },
      {
        provide: AuthService,
        useValue: {
          signedIn: () => false,
          // Invented address.
          session: () => ({ email: 'friend@example.test' }),
          acceptInvite: async () => undefined,
          setPassword: async () => undefined,
          ensureRole: async () => 'member',
          ...overrides,
        },
      },
    ],
  });

const meta: Meta<WelcomePage> = {
  title: 'Pages/Welcome',
  component: WelcomePage,
  decorators: [applicationConfig({ providers: [storyRouter()] })],
};
export default meta;

type Story = StoryObj<WelcomePage>;

/** The invite link was checked; the invited person picks a password. */
export const ChoosePassword: Story = {
  decorators: [auth({})],
};

/** Still checking the invite link. */
export const Checking: Story = {
  decorators: [auth({ acceptInvite: () => new Promise(() => undefined) })],
};

/** The link was used before, or it expired. */
export const LinkExpired: Story = {
  decorators: [
    auth({
      acceptInvite: async () => {
        throw new SignInError(
          'This invite link has expired or was already used. Ask the household’s admin to send a new one.',
        );
      },
    }),
  ],
};
