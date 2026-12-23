import { Component, OnInit } from '@angular/core';
import { endSecondFactor, maxAttempts, mustRestartLogin, pendingSecondFactor, recordFailedCode } from '../../../../../shared/second-factor';
import { Router } from '@angular/router';
import { ClienteService } from '../../services/cliente.service';

declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-verificar-doble-factor',
  templateUrl: './verificar-doble-factor.component.html',
  styleUrls: ['./verificar-doble-factor.component.css']
})
export class VerificarDobleFactorComponent implements OnInit {
  twoFactorCode: string = '';
  loading = false;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(
    private clienteService: ClienteService,
    private router: Router
  ) {}

  ngOnInit() {
    const state = pendingSecondFactor();
    if (!state) return this.leave();
    this.timer = setTimeout(() => {
      if (!this.loading) this.leave();
    }, state.expires - Date.now());
  }

  ngOnDestroy(): void { clearTimeout(this.timer); }

  private leave(): void {
    clearTimeout(this.timer);
    this.twoFactorCode = '';
    endSecondFactor();
    this.router.navigate(['/login']);
  }

  get codigoValido(): boolean {
    return /^(?:[0-9]{6}|[a-f0-9]{20})$/i.test(this.twoFactorCode);
  }

  verifyCode() {
    if (this.loading) return;
    if (!pendingSecondFactor()) return this.leave();
    if (this.codigoValido) {
      this.loading = true;
      const loginData = {
        twoFactorCode: this.twoFactorCode
      };

      this.clienteService.login(loginData).subscribe({
        next: () => {
          clearTimeout(this.timer);
          this.twoFactorCode = '';
          endSecondFactor();
          this.router.navigate(['/inicio']);
        },
        error: (error) => {
          this.loading = false;
          this.twoFactorCode = '';
          const exhausted = mustRestartLogin(error) || (error.status === 401 && recordFailedCode() >= maxAttempts);
          const expired = exhausted || !pendingSecondFactor();
          iziToast.error({
            title: 'Error',
            message: expired && error.status === 429 ? 'Espera unos minutos antes de iniciar sesión de nuevo.' :
              expired ? 'Inicia sesión de nuevo para continuar.' :
              error.status === 429 ? 'Espera antes de volver a intentarlo.' :
              error.status === 401 ? 'Código incorrecto' : 'No se pudo verificar el código. Inténtalo de nuevo.',
            position: 'topRight'
          });
          if (expired) this.leave();
        }
      });
    }
  }
}
