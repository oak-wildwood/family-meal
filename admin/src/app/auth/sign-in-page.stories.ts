import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular-vite';
import { expect, userEvent, within } from 'storybook/test';
import { storyRouter } from '../../../../src/storybook/router';
import { failWith, storySupabaseConfig } from '../../../../src/storybook/http';
import { SignInPage } from './sign-in-page';

const meta: Meta<SignInPage> = {
  title: 'Pages/Sign in',
  component: SignInPage,
  decorators: [
    applicationConfig({
      // Supabase Auth answers 400 to a wrong email or password.
      providers: [
        storyRouter(),
        provideHttpClient(withInterceptors([failWith(400)])),
        storySupabaseConfig,
      ],
    }),
  ],
};
export default meta;

type Story = StoryObj<SignInPage>;

export const Default: Story = {};

/** The email and password didn't match. Invented address. */
export const WrongPassword: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText('Email'), 'owner@example.test');
    await userEvent.type(canvas.getByLabelText('Password'), 'not-it');
    await userEvent.click(canvas.getByRole('button', { name: 'Sign in' }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent('don’t match');
  },
};
