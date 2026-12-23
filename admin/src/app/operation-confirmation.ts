import { Injectable, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { GLOBAL } from './services/GLOBAL';

interface Challenge {
  code: 'CONFIRM_ADMIN';
  action: string;
  resource?: string;
  challenge: string;
  twoFactor: boolean;
}

export function challengeFrom(error: HttpErrorResponse): Challenge | null {
  if (error.status !== 428) return null;
  try {
    const data = typeof error.error === 'string' ? JSON.parse(error.error) : error.error;
    return data?.code === 'CONFIRM_ADMIN' && typeof data.challenge === 'string' ? data : null;
  } catch { return null; }
}

@Injectable({ providedIn: 'root' })
export class OperationConfirmation {
  readonly operation = signal<Challenge | null>(null);
  readonly message = signal('');
  readonly busy = signal(false);
  private pending?: { resolve: (proof: string) => void; reject: (error: HttpErrorResponse) => void };
  private controller?: AbortController;

  request(data: Challenge): Promise<string> {
    if (this.pending) return Promise.reject(this.failure('Termina la confirmación pendiente.'));
    this.message.set('');
    this.operation.set(data);
    return new Promise((resolve, reject) => { this.pending = { resolve, reject }; });
  }

  private failure(error: string, status = 409) {
    return new HttpErrorResponse({ status, error: { error, message: error } });
  }

  cancel(reason = 'Operación cancelada.', status = 409): void {
    this.controller?.abort();
    this.pending?.reject(this.failure(reason, status));
    this.reset();
  }

  private reset(): void {
    this.controller = undefined;
    this.pending = undefined;
    this.operation.set(null);
    this.busy.set(false);
  }

  async confirm(event: Event, password: HTMLInputElement, code: HTMLInputElement): Promise<void> {
    event.preventDefault();
    const operation = this.operation();
    if (!operation || !this.pending || this.busy()) return;
    const pending = this.pending;
    const controller = this.controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const body = JSON.stringify({ challenge: operation.challenge, password: password.value, code: code.value.trim() });
    password.value = code.value = '';
    this.busy.set(true);
    this.message.set('');
    try {
      const res = await fetch(new URL('admin/confirmar-operacion', GLOBAL.url), {
        method: 'POST', credentials: 'include', cache: 'no-store', redirect: 'error',
        headers: { 'Content-Type': 'application/json', 'X-MindFest': 'admin' },
        body, signal: controller.signal
      });
      const data = await res.json();
      if (this.pending !== pending) return;
      if (res.ok && typeof data.proof === 'string') {
        this.reset();
        pending.resolve(data.proof);
      } else if ([401, 409, 429].includes(res.status)) {
        this.cancel(data.error || 'Vuelve a iniciar la operación.', res.status);
      } else {
        this.message.set(data.error || 'No se pudo confirmar la operación.');
      }
    } catch {
      if (this.pending === pending) this.message.set('No se pudo confirmar. Revisa tu conexión y vuelve a intentarlo.');
    } finally {
      clearTimeout(timeout);
      if (this.pending === pending) {
        this.busy.set(false);
        password.focus();
      }
    }
  }
}
