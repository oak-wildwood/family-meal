import type { Meta, StoryObj } from '@storybook/angular-vite';
import { draftList, storyToday } from '../../../../../src/storybook/import-fixtures';
import { importScreenDecorators } from '../../../../../src/storybook/import-stories';
import { DraftsList } from './drafts-list';

/** Story names are the design board's labels; the hill-climb scorer matches on them. */
const meta: Meta<DraftsList> = {
  title: 'Import/Drafts',
  component: DraftsList,
  decorators: importScreenDecorators,
  args: { now: storyToday },
};
export default meta;

type Story = StoryObj<DraftsList>;

export const Drafts: Story = {
  name: '5 · Drafts',
  args: { drafts: draftList },
};

export const NoDrafts: Story = {
  name: '5b · No drafts yet',
  args: { drafts: [] },
};

export const Deleted: Story = {
  name: '5c · Draft deleted, with undo',
  args: {
    drafts: draftList.filter((d) => d.id !== 'draft-gnocchi'),
    deleted: { name: 'Sheet-Pan Gnocchi' },
  },
};
