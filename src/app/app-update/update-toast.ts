import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AppUpdate } from './app-update';

/** "Update ready", as a card at the bottom of the screen. Updating is always the reader's call. */
@Component({
  selector: 'app-update-toast',
  templateUrl: './update-toast.html',
  styleUrl: './update-toast.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdateToast {
  protected readonly app = inject(AppUpdate);
}
