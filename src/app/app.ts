import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ThemeToggle } from '@shared/theme-toggle/theme-toggle';
import { UpdateToast } from '@shared/app-update/update-toast';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ThemeToggle, UpdateToast],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {}
