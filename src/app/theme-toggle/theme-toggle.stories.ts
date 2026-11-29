import type { Meta, StoryObj } from '@storybook/angular-vite';
import { ThemeToggle } from './theme-toggle';

const meta: Meta<ThemeToggle> = {
  title: 'Components/Theme toggle',
  component: ThemeToggle,
  parameters: { layout: 'centered' },
};
export default meta;

type Story = StoryObj<ThemeToggle>;

export const Default: Story = {};
