import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { UpdateToast } from '@shared/app-update/update-toast';
import { ThemeToggle } from '@shared/theme-toggle/theme-toggle';

/** The household app (ADR 0008): drafts, import, editing and the household, then the plan. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ThemeToggle, UpdateToast],
  template: `<app-theme-toggle />
    <router-outlet />
    <app-update-toast />`,
})
export class App {}
