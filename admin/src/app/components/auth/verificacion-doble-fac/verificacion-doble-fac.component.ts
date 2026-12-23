import { endSecondFactor, maxAttempts, mustRestartLogin, pendingSecondFactor, recordFailedCode } from '../../../../../../shared/second-factor';
import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { AdminService } from '../../../services/admin.service';

declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-verificacion-doble-fac',
  templateUrl: './verificacion-doble-fac.component.html',
  styleUrls: ['./verificacion-doble-fac.component.css']
})
export class VerificacionDobleFacComponent implements OnInit {
  
  public codigo_2fa: string = '';
  public loading: boolean = false;
  public intentos_fallidos: number = 0;
  public max_intentos = maxAttempts;
  private expires = 0;
  public tiempo_restante: number = 300; // 5 minutos
  private timer: any;

  constructor(
    private _adminService: AdminService,
    private _router: Router
  ) { }

  ngOnInit(): void {
    const state = pendingSecondFactor();
    if (!state) return this.limpiar_y_regresar();
    this.expires = state.expires;
    this.intentos_fallidos = state.attempts;
    this.tiempo_restante = Math.ceil((this.expires - Date.now()) / 1000);
    this.iniciar_temporizador();
  }

  ngOnDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  verificar_codigo_2fa(): void {
    if (this.loading) return;
    if (!pendingSecondFactor()) return this.limpiar_y_regresar();
    if (!this.codigoValido) {
      iziToast.warning({
        title: 'Código Incompleto',
        message: 'Utiliza tu autenticador o un código de recuperación',
        position: 'topRight'
      });
      return;
    }

    if (this.intentos_fallidos >= this.max_intentos) {
      iziToast.error({
        title: 'Demasiados Intentos',
        message: 'Has excedido el número máximo de intentos. Inicia sesión nuevamente.',
        position: 'topRight'
      });
      this.limpiar_y_regresar();
      return;
    }

    this.loading = true;

    // Realizar login completo con 2FA
    const loginData = {
      twoFactorCode: this.codigo_2fa
    };

    this._adminService.login(loginData).subscribe(
      response => {
        
        endSecondFactor();
        clearInterval(this.timer);
        this.codigo_2fa = '';
        this.loading = false;
        
        iziToast.success({
          title: '¡Bienvenido!',
          message: 'Autenticación completada exitosamente',
          position: 'topRight'
        });

        // Redirigir al dashboard
        this._router.navigate([response.usuario.rol === 'Admin' ? '/dashboard' : '/panel/proveedores']);
      },
      error => {
        console.error('❌ Error en verificación 2FA:');
        this.loading = false;
        this.codigo_2fa = '';
        if (mustRestartLogin(error)) {
          iziToast.warning({title:'Verificación finalizada', position:'topRight',
            message:error.status === 429 ? 'Espera unos minutos antes de iniciar sesión de nuevo.' : 'Inicia sesión de nuevo para continuar.'});
          return this.limpiar_y_regresar();
        }
        if (error.status !== 401) {
          iziToast.error({title:'Verificación', position:'topRight',
            message:error.status === 429 ? 'Espera antes de volver a intentarlo.' : 'No se pudo verificar el código. Inténtalo de nuevo.'});
          return;
        }
        this.intentos_fallidos = recordFailedCode();
        if (this.intentos_fallidos >= this.max_intentos) {
          iziToast.error({
            title: 'Bloqueado',
            message: 'Demasiados intentos fallidos. Serás redirigido al login.',
            position: 'topRight'
          });
          
          this.limpiar_y_regresar();
        } else {
          const intentos_restantes = this.max_intentos - this.intentos_fallidos;
          iziToast.error({
            title: 'Código Incorrecto',
            message: `Código inválido. Te quedan ${intentos_restantes} intentos.`,
            position: 'topRight'
          });
        }

      }
    );
  }

  iniciar_temporizador(): void {
    this.timer = setInterval(() => {
      this.tiempo_restante = Math.max(0, Math.ceil((this.expires - Date.now()) / 1000));
      
      if (!this.loading && this.tiempo_restante <= 0) {
        clearInterval(this.timer);
        iziToast.warning({
          title: 'Tiempo Agotado',
          message: 'El tiempo para ingresar el código ha expirado.',
          position: 'topRight'
        });
        this.limpiar_y_regresar();
      }
    }, 1000);
  }

  obtener_tiempo_formato(): string {
    const minutos = Math.floor(this.tiempo_restante / 60);
    const segundos = this.tiempo_restante % 60;
    return `${minutos}:${segundos.toString().padStart(2, '0')}`;
  }

  limpiar_y_regresar(): void {
    endSecondFactor();
    if (this.timer) {
      clearInterval(this.timer);
    }
    this._router.navigate(['/login']);
  }

  volver_al_login(): void {
    this.limpiar_y_regresar();
  }

  get codigoValido(): boolean {
    return /^(?:[0-9]{6}|[a-f0-9]{20})$/i.test(this.codigo_2fa);
  }
}
