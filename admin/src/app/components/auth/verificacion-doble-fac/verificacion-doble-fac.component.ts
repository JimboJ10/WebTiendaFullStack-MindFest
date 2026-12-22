import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { AdminService } from '../../../services/admin.service';

declare var iziToast: any;

@Component({
  selector: 'app-verificacion-doble-fac',
  templateUrl: './verificacion-doble-fac.component.html',
  styleUrls: ['./verificacion-doble-fac.component.css']
})
export class VerificacionDobleFacComponent implements OnInit {
  
  public codigo_2fa: string = '';
  public loading: boolean = false;
  public intentos_fallidos: number = 0;
  public max_intentos: number = 5;
  public email: string = '';
  public tiempo_restante: number = 300; // 5 minutos
  private timer: any;

  constructor(
    private _adminService: AdminService,
    private _router: Router
  ) { }

  ngOnInit(): void {
    this.cargar_datos_temporales();
    this.iniciar_temporizador();
  }

  ngOnDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  cargar_datos_temporales(): void {
    // Obtener datos del login temporal
    const loginData = sessionStorage.getItem('loginTemporal');
    
    if (!loginData) {
      iziToast.error({
        title: 'Error',
        message: 'Sesión expirada. Inicia sesión nuevamente.',
        position: 'topRight'
      });
      this._router.navigate(['/login']);
      return;
    }

    try {
      const data = JSON.parse(loginData);
      this.email = data.email;
      this.intentos_fallidos = data.intentos || 0;
    } catch (error) {
      console.error('❌ Error al cargar datos temporales:');
      this._router.navigate(['/login']);
    }
  }

  verificar_codigo_2fa(): void {
    if (this.loading) return;
    if (!this.codigo_2fa || this.codigo_2fa.length !== 6) {
      iziToast.warning({
        title: 'Código Incompleto',
        message: 'Ingresa el código de 6 dígitos de tu aplicación de autenticación',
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
      email: this.email,
      twoFactorCode: this.codigo_2fa
    };

    this._adminService.login(loginData).subscribe(
      response => {
        
        // Limpiar datos temporales
        sessionStorage.removeItem('loginTemporal');

        // Guardar token y datos de usuario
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
        this.intentos_fallidos++;
        
        // Actualizar intentos en sessionStorage
        const loginTemp = JSON.parse(sessionStorage.getItem('loginTemporal') || '{}');
        loginTemp.intentos = this.intentos_fallidos;
        sessionStorage.setItem('loginTemporal', JSON.stringify(loginTemp));

        if (this.intentos_fallidos >= this.max_intentos) {
          iziToast.error({
            title: 'Bloqueado',
            message: 'Demasiados intentos fallidos. Serás redirigido al login.',
            position: 'topRight'
          });
          
          setTimeout(() => {
            this.limpiar_y_regresar();
          }, 3000);
        } else {
          const intentos_restantes = this.max_intentos - this.intentos_fallidos;
          iziToast.error({
            title: 'Código Incorrecto',
            message: `Código inválido. Te quedan ${intentos_restantes} intentos.`,
            position: 'topRight'
          });
        }

        // Limpiar código para nuevo intento
        this.codigo_2fa = '';
      }
    );
  }

  iniciar_temporizador(): void {
    this.timer = setInterval(() => {
      this.tiempo_restante--;
      
      if (this.tiempo_restante <= 0) {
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
    sessionStorage.removeItem('loginTemporal');
    if (this.timer) {
      clearInterval(this.timer);
    }
    this._router.navigate(['/login']);
  }

  volver_al_login(): void {
    this.limpiar_y_regresar();
  }

  // Permitir solo números en el input
  solo_numeros(event: any): void {
    const charCode = event.which ? event.which : event.keyCode;
    if (charCode < 48 || charCode > 57) {
      event.preventDefault();
    }
  }

  on_codigo_change(): void {
    // La verificación se envía una sola vez desde el formulario.
    this.codigo_2fa = this.codigo_2fa.replace(/\D/g, '').slice(0, 6);
  }

}
