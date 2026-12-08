import type { Meta, StoryObj } from '@storybook/angular-vite';
import { Logo } from './logo';

const meta: Meta<Logo> = {
  title: 'Components/Logo',
  component: Logo,
  parameters: { layout: 'centered' },
};
export default meta;

type Story = StoryObj<Logo>;

export const Default: Story = {};

export const Large: Story = { args: { size: 96 } };
