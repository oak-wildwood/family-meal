import { storyRouter } from '../../../storybook/router';
import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular-vite';
import { grainBowl, lentilSoup, lentilSoupLinked, toast } from '../../../storybook/fixtures';
import { RecipePage } from './recipe-page';

const meta: Meta<RecipePage> = {
  title: 'Pages/Recipe page',
  component: RecipePage,
  decorators: [applicationConfig({ providers: [storyRouter()] })],
};
export default meta;

type Story = StoryObj<RecipePage>;

export const Default: Story = { args: { recipe: lentilSoup } };

/** Ingredient groups ("For the dressing"), step titles and a long name that wraps. */
export const GroupsAndStepTitles: Story = { args: { recipe: grainBowl } };

/** Made at 2/3: scaled lines and step amounts are marked, and one note sits above the steps. */
export const ScaledTwoThirds: Story = { args: { recipe: lentilSoupLinked, size: 2 / 3 } };

/** Doubled. */
export const ScaledDouble: Story = { args: { recipe: lentilSoupLinked, size: 2 } };

/** No category, tags, notes or source. */
export const Minimal: Story = { args: { recipe: toast } };

/** An invented stand-in photo, drawn inline so the story never reaches the network. */
const photo =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900">' +
      '<rect width="1200" height="900" fill="#d9c29a"/>' +
      '<circle cx="600" cy="450" r="300" fill="#f3ead8"/>' +
      '<circle cx="600" cy="450" r="230" fill="#a0522d"/>' +
      '</svg>',
  );

/** Wide stories skip the project's phone modes, so each costs one snapshot (AGENTS.md). */
const phoneOff = { 'light phone': { disable: true }, 'dark phone': { disable: true } };

const desktop = {
  globals: { viewport: { value: 'desktop', isRotated: false } },
  parameters: {
    chromatic: {
      modes: { ...phoneOff, 'light desktop': { theme: 'light', viewport: 'desktop' } },
    },
  },
};

const tablet = {
  globals: { viewport: { value: 'tablet', isRotated: false } },
  parameters: {
    chromatic: { modes: { ...phoneOff, 'light tablet': { theme: 'light', viewport: 'tablet' } } },
  },
};

/** Desktop: words beside the photo, ingredients in a card that stays in view. */
export const Desktop: Story = { args: { recipe: { ...lentilSoup, image: photo } }, ...desktop };

/** Desktop with no photo: the words take the full width. */
export const DesktopNoPhoto: Story = { args: { recipe: grainBowl }, ...desktop };

/** Tablet: the photo as a band on top, then ingredients beside the steps. */
export const Tablet: Story = { args: { recipe: { ...lentilSoup, image: photo } }, ...tablet };
