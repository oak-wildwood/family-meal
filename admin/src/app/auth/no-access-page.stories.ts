import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular-vite';
import { storyRouter } from '../../../../src/storybook/router';
import { AuthService } from '@shared/auth/auth.service';
import { NoAccessPage } from './no-access-page';

const meta: Meta<NoAccessPage> = {
  title: 'Pages/No access',
  component: NoAccessPage,
  decorators: [
    applicationConfig({
      providers: [
        storyRouter(),
        {
          provide: AuthService,
          // Invented address.
          useValue: { session: () => ({ email: 'member@example.test' }), signOut: async () => {} },
        },
      ],
    }),
  ],
};
export default meta;

type Story = StoryObj<NoAccessPage>;

/** A household member opened an admin page (drafts, import, edit). */
export const AdminOnly: Story = { args: { reason: 'admin' } };

/** Someone signed in who isn't in the household opened a household page. */
export const NotInHousehold: Story = { args: { reason: 'household' } };

/** The role lookup couldn't reach the server, so it offers Try again. */
export const Unchecked: Story = { args: { reason: 'unchecked', next: '/admin' } };
