import { provideRouter, withDisabledInitialNavigation } from '@angular/router';

/**
 * Router for stories: links render, but nothing navigates on load. Storybook serves
 * stories from iframe.html, which no app route matches.
 */
export const storyRouter = () => provideRouter([], withDisabledInitialNavigation());
