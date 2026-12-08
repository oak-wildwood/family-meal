import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular-vite';
import { storyRouter } from '../../../../src/storybook/router';
import { AuthService, SignInError } from '@shared/auth/auth.service';
import { WelcomePage } from './welcome-page';

const auth = (overrides: Record<string, unknown>) =>
  applicationConfig({
    providers: [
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
  args: { token_hash: 'story-token' } as never,
  decorators: [auth({})],
};

/** Still checking the invite link. */
export const Checking: Story = {
  args: { token_hash: 'story-token' } as never,
  decorators: [auth({ acceptInvite: () => new Promise(() => undefined) })],
};

/** The link was used before, or it expired. */
export const LinkExpired: Story = {
  args: { token_hash: 'story-token' } as never,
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
