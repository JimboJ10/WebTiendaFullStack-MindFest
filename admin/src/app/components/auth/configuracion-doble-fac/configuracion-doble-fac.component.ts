import { sessionMarker, sessionProfile, signOut } from '../../../auth.interceptor';
import { Component } from '@angular/core';
import { TwoFactorService } from '../../../services/two-factor.service';
import { Router } from '@angular/router';
import Swal from 'sweetalert2';

declare var iziToast: any;

@Component({
  selector: 'app-configuracion-doble-fac',
  templateUrl: './configuracion-doble-fac.component.html',
  styleUrls: ['./configuracion-doble-fac.component.css']
})
export class ConfiguracionDobleFacComponent {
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

  constructor(
    private _twoFactorService: TwoFactorService,
    private _router: Router
  ) { }

  ngOnInit(): void {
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

    this._twoFactorService.configurar_2fa(this.usuario.email, this.token).subscribe(
      response => {
        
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
        this.paso_actual = 1;
        
        iziToast.error({
          title: 'Error',
          message: 'No se pudo generar la configuración 2FA',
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
    Swal.fire({
      title: 'Desactivar autenticación 2FA',
      input: 'text',
      inputPlaceholder: 'Código de tu aplicación de autenticación',
      inputValidator: value => /^\d{6}$/.test(value) ? null : 'Ingresa un código de seis dígitos',
      html: `
        <div class="text-center">
          <i class="fas fa-shield-slash fa-4x text-warning mb-3"></i>
          <p class="text-muted mb-3">
            Estás a punto de <strong>desactivar</strong> la autenticación de dos factores.
          </p>
          <div class="alert alert-warning text-left">
            <h6><i class="fas fa-exclamation-triangle me-2"></i>Esto significa que:</h6>
            <ul class="mb-0">
              <li>Tu cuenta tendrá <strong>menos seguridad</strong></li>
              <li>Solo necesitarás email y contraseña para acceder</li>
              <li>Serás más vulnerable a ataques</li>
            </ul>
          </div>
          <p class="small text-muted mt-3">
            ¿Estás seguro de que deseas continuar?
          </p>
        </div>
      `,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc3545',
      cancelButtonColor: '#6c757d',
      confirmButtonText: '<i class="fas fa-shield-slash me-2"></i>Sí, Desactivar 2FA',
      cancelButtonText: '<i class="fas fa-times me-2"></i>Cancelar',
      reverseButtons: true,
      focusCancel: true,
      allowOutsideClick: false,
      allowEscapeKey: true,
      buttonsStyling: true,
      customClass: {
        popup: 'swal-popup-2fa',
        title: 'swal-title-2fa',
        htmlContainer: 'swal-html-2fa',
        confirmButton: 'swal-confirm-danger',
        cancelButton: 'swal-cancel-secondary'
      },
      backdrop: true,
      heightAuto: false,
      width: '500px',
      padding: '2rem'
    }).then((result) => {
      if (result.isConfirmed) {
        // Mostrar loading mientras se desactiva
        Swal.fire({
          title: 'Desactivando 2FA...',
          html: `
            <div class="text-center">
              <div class="spinner-border text-warning mb-3" role="status">
                <span class="sr-only">Cargando...</span>
              </div>
              <p class="text-muted">Desactivando la autenticación de dos factores...</p>
            </div>
          `,
          allowOutsideClick: false,
          allowEscapeKey: false,
          showConfirmButton: false,
          customClass: {
            popup: 'swal-loading-popup'
          }
        });

        this.loading = true;

        this._twoFactorService.cambiar_estado_2fa(this.usuario.email, false, this.token!, result.value).subscribe(
          response => {
            
            this.estado_2fa_actual = false;
            this.paso_actual = 1;
            this.loading = false;
            
            // Limpiar datos
            this.qr_code = '';
            this.secret_key = '';
            this.codigo_verificacion = '';
            this.verificacion_exitosa = false;
            
            // Cerrar loading y mostrar éxito
            Swal.fire({
              title: '✅ 2FA Desactivado',
              html: `
                <div class="text-center">
                  <i class="fas fa-shield-slash fa-4x text-warning mb-3"></i>
                  <h5 class="text-warning mb-3">Autenticación Desactivada</h5>
                  <p class="text-muted mb-3">
                    La autenticación de dos factores ha sido <strong>desactivada</strong> correctamente.
                  </p>
                  <div class="alert alert-info">
                    <i class="fas fa-info-circle me-2"></i>
                    Puedes reactivarla cuando quieras desde esta misma pantalla.
                  </div>
                </div>
              `,
              icon: 'success',
              confirmButtonColor: '#007bff',
              confirmButtonText: '<i class="fas fa-check me-2"></i>Entendido',
              customClass: {
                popup: 'swal-success-popup',
                confirmButton: 'swal-confirm-primary'
              },
              timer: 5000,
              timerProgressBar: true
            });

            // También mostrar toast para mayor claridad
            iziToast.warning({
              title: '2FA Desactivado',
              message: 'La autenticación de dos factores ha sido desactivada',
              position: 'topRight',
              timeout: 4000
            });
          },
          error => {
            console.error('❌ Error al desactivar 2FA:');
            this.loading = false;
            
            // Mostrar error con SweetAlert
            Swal.fire({
              title: '❌ Error al Desactivar',
              html: `
                <div class="text-center">
                  <i class="fas fa-exclamation-triangle fa-4x text-danger mb-3"></i>
                  <h5 class="text-danger mb-3">No se pudo desactivar</h5>
                  <p class="text-muted mb-3">
                    Ocurrió un error al intentar desactivar la autenticación de dos factores.
                  </p>
                  <div class="alert alert-danger">
                    <strong>Error:</strong> ${error.error?.message || 'Error de conexión'}
                  </div>
                  <p class="small text-muted">
                    Por favor, inténtalo nuevamente o contacta al administrador.
                  </p>
                </div>
              `,
              icon: 'error',
              confirmButtonColor: '#dc3545',
              confirmButtonText: '<i class="fas fa-redo me-2"></i>Intentar Nuevamente',
              customClass: {
                popup: 'swal-error-popup',
                confirmButton: 'swal-confirm-danger'
              }
            });

            // También mostrar toast de error
            iziToast.error({
              title: 'Error',
              message: 'No se pudo desactivar la autenticación de dos factores',
              position: 'topRight'
            });
          }
        );
      } else if (result.dismiss === Swal.DismissReason.cancel) {
        // Usuario canceló - mostrar confirmación
        iziToast.info({
          title: 'Operación Cancelada',
          message: 'La autenticación 2FA sigue activa',
          position: 'topRight',
          timeout: 3000
        });
      }
    });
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
