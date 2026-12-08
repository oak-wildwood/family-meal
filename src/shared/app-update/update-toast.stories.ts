import { signal } from '@angular/core';
import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular-vite';
import { AppUpdate } from './app-update';
import { UpdateToast } from './update-toast';

const meta: Meta<UpdateToast> = {
  title: 'Components/Update toast',
  component: UpdateToast,
};
export default meta;

type Story = StoryObj<UpdateToast>;

/** Stands in for the service worker, which stories never register. */
const withUpdate = (reloading: boolean) =>
  applicationConfig({
    providers: [
      {
        provide: AppUpdate,
        useValue: {
          visible: signal(true),
          reloading: signal(reloading),
          later: () => undefined,
          update: () => undefined,
        },
      },
    ],
  });

/** A new version is waiting. */
export const Ready: Story = { decorators: [withUpdate(false)] };

/** The reader tapped Update: the spinner stays until the page reloads. */
export const Updating: Story = { decorators: [withUpdate(true)] };
