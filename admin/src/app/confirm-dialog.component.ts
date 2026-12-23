import { Component, ElementRef, inject, OnDestroy, viewChild, afterNextRender } from '@angular/core';
import { OperationConfirmation } from './operation-confirmation';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  template: `
    <dialog #dialog aria-labelledby="confirm-title" (cancel)="confirmation.cancel()">
      <form (submit)="confirmation.confirm($event, password, code)">
        <h2 id="confirm-title">Confirma tu identidad</h2>
        <p>{{ confirmation.operation()?.action }}
          @if (confirmation.operation()?.resource) { <strong>#{{ confirmation.operation()?.resource }}</strong> }
        </p>
        <label for="confirm-password">Tu contraseña</label>
        <input class="form-control" #password id="confirm-password" type="password"
          required maxlength="1024" autocomplete="current-password" autofocus>
        <div [hidden]="!confirmation.operation()?.twoFactor">
          <label for="confirm-code">Código del autenticador o de recuperación</label>
          <input class="form-control" #code id="confirm-code" autocomplete="one-time-code"
            [required]="!!confirmation.operation()?.twoFactor" maxlength="20">
          <small>Si acabas de usar un código, espera a que aparezca el siguiente.</small>
        </div>
        <p role="alert">{{ confirmation.message() }}</p>
        <footer>
          <button type="button" class="btn btn-secondary" (click)="confirmation.cancel()">Cancelar</button>
          <button type="submit" class="btn btn-primary" [disabled]="confirmation.busy()">
            {{ confirmation.busy() ? 'Verificando…' : 'Confirmar' }}
          </button>
        </footer>
      </form>
    </dialog>
  `,
  styles: [`
    dialog { width:min(92vw, 27rem); max-height:90dvh; padding:1.5rem; margin:auto; border:0;
      border-radius:1rem; color:#25283b; box-shadow:0 1rem 3rem #12142b40; }
    dialog::backdrop { background:#15172b99 }
    h2 { font-size:1.3rem }
    label { margin:.8rem 0 .3rem; display:block }
    small { display:block; margin-top:.4rem }
    [role=alert] { color:#aa1732; margin:1rem 0 }
    footer { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:.6rem }
  `]
})
export class ConfirmDialogComponent implements OnDestroy {
  readonly confirmation = inject(OperationConfirmation);
  private dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.showModal());
  }

  ngOnDestroy(): void {
    this.dialog().nativeElement.close();
  }
}
