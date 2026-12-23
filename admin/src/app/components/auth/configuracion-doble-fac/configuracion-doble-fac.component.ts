import { HttpClient } from '@angular/common/http';
import { GLOBAL } from '../../../services/GLOBAL';
import { sessionMarker, sessionProfile, signOut } from '../../../auth.interceptor';
import { Component } from '@angular/core';
import { TwoFactorService } from '../../../services/two-factor.service';
import { Router } from '@angular/router';

declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-configuracion-doble-fac',
  templateUrl: './configuracion-doble-fac.component.html',
  styleUrls: ['./configuracion-doble-fac.component.css']
})
export class ConfiguracionDobleFacComponent {
  passwordActual = '';
  codigoActual = '';
  respaldos: string[] = [];
  obligatorio = false;
  sesiones: {id:string; current:boolean; agent:string; createdAt:number}[] = [];

  listarSesiones() {
    this.http.get<typeof this.sesiones>(GLOBAL.url + '2fa/sesiones').subscribe({
      next: items => this.sesiones = items,
      error: () => iziToast.error({ message: 'No se pudieron consultar las sesiones' })
    });
  }

  cerrarSesion(id:string) {
    this.http.delete(GLOBAL.url + '2fa/sesiones/' + id).subscribe({
      next: () => this.listarSesiones(),
      error: () => this.listarSesiones()
    });
  }

  async cerrarTodas(): Promise<void> {
    if (!window.confirm('¿Cerrar la sesión en todos tus dispositivos?')) return;
    try {
      await signOut(true);
      location.replace('/login');
    } catch { window.alert('No se pudieron cerrar todas las sesiones. Vuelve a iniciar sesión.'); }
  }

  public usuario: any = {};
  public token: string | null = null;
  public loading: boolean = false;
  
  // Estados del proceso
  public paso_actual: number = 1;
  public estado_2fa_actual: boolean = false;
  
  // Datos de configuración
  public qr_code: string = '';
  public secret_key: string = '';
  public codigo_verificacion: string = '';
  
  // Control de UI
  public mostrar_secret: boolean = false;
  public verificacion_exitosa: boolean = false;

  constructor(private http: HttpClient,
    private _twoFactorService: TwoFactorService,
    private _router: Router
  ) { }

  ngOnInit(): void {
    this.listarSesiones();
    this.cargar_usuario();
    this.verificar_estado_2fa();
  }

  cargar_usuario(): void {
    this.token = sessionMarker();
    
    if (!this.token) {
      this._router.navigate(['/login']);
      return;
    }

    try {
      const payload = sessionProfile();
      this.usuario = {
        usuarioid: payload.usuarioid,
        nombres: payload.nombres,
        apellidos: payload.apellidos,
        email: payload.email,
        rol: payload.rol
      };
      
    } catch (error) {
      console.error('❌ Error al decodificar token:');
      this._router.navigate(['/login']);
    }
  }

  verificar_estado_2fa(): void {
    if (!this.usuario.email || !this.token) return;

    this.loading = true;
    
    this._twoFactorService.obtener_estado_2fa(this.usuario.email, this.token).subscribe(
      response => {
        this.obligatorio = response.mandatory;
        this.estado_2fa_actual = response.enabled || false;
        this.loading = false;
        
        if (this.estado_2fa_actual) {
          this.paso_actual = 4; // Ya está configurado
        }
      },
      error => {
        console.error('❌ Error al verificar estado 2FA:');
        this.loading = false;
        this.estado_2fa_actual = false;
      }
    );
  }

  iniciar_configuracion_2fa(): void {
    if (!this.usuario.email || !this.token) {
      iziToast.error({
        title: 'Error',
        message: 'Información de usuario no disponible',
        position: 'topRight'
      });
      return;
    }

    this.loading = true;
    this.paso_actual = 2;

    this._twoFactorService.configurar_2fa(this.usuario.email, this.token, this.passwordActual, this.codigoActual).subscribe(
      response => {
        
        this.passwordActual = this.codigoActual = '';
        this.qr_code = response.qrCode;
        this.secret_key = response.secret;
        this.loading = false;
        
        iziToast.success({
          title: 'QR Generado',
          message: 'Escanea el código QR con tu aplicación de autenticación',
          position: 'topRight'
        });
      },
      error => {
        console.error('❌ Error al configurar 2FA:');
        this.loading = false;
        this.paso_actual = this.estado_2fa_actual ? 4 : 1;
        this.passwordActual = this.codigoActual = '';
        iziToast.error({
          title: 'Error',
          message: 'Revisa tu contraseña y, si ya tienes 2FA, usa un código nuevo',
          position: 'topRight'
        });
      }
    );
  }

  verificar_codigo_2fa(): void {
    if (!this.codigo_verificacion || this.codigo_verificacion.length !== 6) {
      iziToast.warning({
        title: 'Código Incompleto',
        message: 'Ingresa el código de 6 dígitos',
        position: 'topRight'
      });
      return;
    }

    this.loading = true;

    this._twoFactorService.verificar_2fa(this.codigo_verificacion).subscribe(
      response => {
        
        if (response.success) {
          this.verificacion_exitosa = true;
          this.paso_actual = 3;
          this.loading = false;
          
          iziToast.success({
            title: '¡Verificación Exitosa!',
            message: 'El código es correcto. Procediendo a activar 2FA...',
            position: 'topRight'
          });
          
          // Activar 2FA automáticamente después de verificación exitosa
          setTimeout(() => {
            this.activar_2fa();
          }, 1500);
        }
      },
      error => {
        console.error('❌ Error en verificación 2FA:');
        this.loading = false;
        
        iziToast.error({
          title: 'Código Incorrecto',
          message: 'El código ingresado no es válido. Inténtalo nuevamente.',
          position: 'topRight'
        });
      }
    );
  }

  activar_2fa(): void {
    this.loading = true;

    this._twoFactorService.cambiar_estado_2fa(this.usuario.email, true, this.token!).subscribe(
      response => {
        
        this.respaldos = response.recoveryCodes;
        this.qr_code = this.secret_key = this.codigo_verificacion = '';
        this.listarSesiones();
        this.estado_2fa_actual = true;
        this.paso_actual = 4;
        this.loading = false;
        
        iziToast.success({
          title: '¡2FA Activado!',
          message: 'La autenticación de dos factores ha sido activada correctamente',
          position: 'topRight',
          timeout: 5000
        });
      },
      error => {
        console.error('❌ Error al activar 2FA:');
        this.loading = false;
        
        iziToast.error({
          title: 'Error',
          message: 'No se pudo activar la autenticación de dos factores',
          position: 'topRight'
        });
      }
    );
  }

  desactivar_2fa(): void {
    if (!window.confirm('¿Desactivar la autenticación en dos pasos?')) return;
    this._twoFactorService.cambiar_estado_2fa(this.usuario.email, false, this.token!, this.codigoActual, this.passwordActual)
      .subscribe({
        next: () => {
          this.estado_2fa_actual = false;
          this.paso_actual = 1;
          this.respaldos = [];
          this.listarSesiones();
        },
        error: () => iziToast.error({ message: 'Revisa tu contraseña y usa un código nuevo' })
      });
    this.passwordActual = this.codigoActual = '';
  }

  toggle_mostrar_secret(): void {
    this.mostrar_secret = !this.mostrar_secret;
  }

  copiar_secret(): void {
    navigator.clipboard.writeText(this.secret_key).then(() => {
      iziToast.info({
        title: 'Copiado',
        message: 'Clave secreta copiada al portapapeles',
        position: 'topRight',
        timeout: 2000
      });
    });
  }

  volver_al_dashboard(): void {
    this._router.navigate(['/dashboard']);
  }

  obtener_nombre_completo(): string {
    return `${this.usuario.nombres} ${this.usuario.apellidos}`.trim();
  }
}
