import { signal } from '@angular/core';
import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular-vite';
import { storyRouter } from '../../storybook/router';
import { AuthService } from '../auth/auth.service';
import { AdminHome } from './admin-home';

const meta: Meta<AdminHome> = {
  title: 'Pages/Admin',
  component: AdminHome,
  decorators: [
    applicationConfig({
      providers: [
        storyRouter(),
        // An invented owner; the story never signs anyone in.
        {
          provide: AuthService,
          useValue: { session: signal({ email: 'owner@example.test' }), signOut: async () => {} },
        },
      ],
    }),
  ],
};
export default meta;

export const SignedIn: StoryObj<AdminHome> = {};
