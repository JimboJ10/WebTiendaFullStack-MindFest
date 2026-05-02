import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { AdminService } from '../../../services/admin.service';

declare var iziToast: any;

@Component({
  selector: 'app-cambiar-password',
  templateUrl: './cambiar-password.component.html',
  styleUrls: ['./cambiar-password.component.css']
})
export class CambiarPasswordComponent implements OnInit {
  
  public currentPassword: string = '';
  public newPassword: string = '';
  public confirmPassword: string = '';
  public loading: boolean = false;
  public passwordStrength: any = { valid: false, errors: [] };
  public showCurrentPassword: boolean = false;
  public showNewPassword: boolean = false;
  public showConfirmPassword: boolean = false;
  public usuario: any = {};

  constructor(
    private adminService: AdminService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.cargarUsuario();
  }

  cargarUsuario(): void {
    const token = localStorage.getItem('token');
    if (token) {
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        this.usuario = {
          nombres: payload.nombres || 'Usuario',
          apellidos: payload.apellidos || '',
          email: payload.email || ''
        };
      } catch (error) {
        console.error('Error al decodificar token:', error);
        this.router.navigate(['/login']);
      }
    } else {
      this.router.navigate(['/login']);
    }
  }

  onPasswordChange(): void {
    this.passwordStrength = this.adminService.validarPasswordSegura(this.newPassword);
  }

  cambiarPassword(form: any): void {
    if (form.valid && this.passwordsMatch() && this.passwordStrength.valid) {
      this.loading = true;

      const datos = {
        currentPassword: this.currentPassword,
        newPassword: this.newPassword
      };

      this.adminService.cambiarPassword(datos).subscribe({
        next: (response) => {
          this.loading = false;
          
          iziToast.success({
            title: '¡Contraseña Actualizada!',
            message: response.message || 'Tu contraseña ha sido cambiada exitosamente',
            position: 'topRight',
            timeout: 5000
          });

          // Limpiar formulario
          this.limpiarFormulario();
          
          // Opcional: cerrar sesión para que vuelva a loguearse con la nueva contraseña
          this.mostrarOpcionCerrarSesion();

        },
        error: (error) => {
          this.loading = false;
          console.error('Error al cambiar contraseña:', error);
          
          let errorMessage = 'Error al cambiar la contraseña';
          if (error.status === 400) {
            errorMessage = error.error?.error || 'La contraseña actual es incorrecta';
          } else if (error.error?.error) {
            errorMessage = error.error.error;
          }

          iziToast.error({
            title: 'Error',
            message: errorMessage,
            position: 'topRight',
            timeout: 8000
          });
        }
      });
    } else {
      this.markFormErrors();
    }
  }

  passwordsMatch(): boolean {
    return this.newPassword === this.confirmPassword;
  }

  toggleCurrentPasswordVisibility(): void {
    this.showCurrentPassword = !this.showCurrentPassword;
  }

  toggleNewPasswordVisibility(): void {
    this.showNewPassword = !this.showNewPassword;
  }

  toggleConfirmPasswordVisibility(): void {
    this.showConfirmPassword = !this.showConfirmPassword;
  }

  private limpiarFormulario(): void {
    this.currentPassword = '';
    this.newPassword = '';
    this.confirmPassword = '';
    this.passwordStrength = { valid: false, errors: [] };
  }

  private markFormErrors(): void {
    if (!this.passwordsMatch()) {
      iziToast.warning({
        title: 'Contraseñas no coinciden',
        message: 'La nueva contraseña y su confirmación no son iguales',
        position: 'topRight'
      });
    } else if (!this.passwordStrength.valid) {
      iziToast.warning({
        title: 'Contraseña débil',
        message: 'La nueva contraseña no cumple con los requisitos de seguridad',
        position: 'topRight'
      });
    }
  }

  private mostrarOpcionCerrarSesion(): void {
    setTimeout(() => {
      iziToast.question({
        timeout: 10000,
        close: false,
        overlay: true,
        displayMode: 'once',
        id: 'question',
        zindex: 999,
        title: 'Contraseña Actualizada',
        message: '¿Deseas cerrar sesión para que vuelvas a ingresar con tu nueva contraseña?',
        position: 'center',
        buttons: [
          ['<button><b>Sí, cerrar sesión</b></button>', (instance: any, toast: any) => {
            instance.hide({ transitionOut: 'fadeOut' }, toast, 'button');
            this.cerrarSesion();
          }, true],
          ['<button>Continuar aquí</button>', (instance: any, toast: any) => {
            instance.hide({ transitionOut: 'fadeOut' }, toast, 'button');
          }]
        ]
      });
    }, 2000);
  }

  cerrarSesion(): void {
    localStorage.clear();
    this.router.navigate(['/login']);
  }

  obtenerNombreCompleto(): string {
    if (this.usuario.nombres && this.usuario.apellidos) {
      return `${this.usuario.nombres} ${this.usuario.apellidos}`;
    }
    return this.usuario.nombres || 'Usuario';
  }

  obtenerIniciales(): string {
    const nombres = this.usuario.nombres || 'U';
    const apellidos = this.usuario.apellidos || '';
    
    if (apellidos) {
      return `${nombres.charAt(0)}${apellidos.charAt(0)}`.toUpperCase();
    }
    return nombres.substring(0, 2).toUpperCase();
  }

  hasLowercase(): boolean {
    return /[a-z]/.test(this.newPassword || '');
  }
  
  hasUppercase(): boolean {
    return /[A-Z]/.test(this.newPassword || '');
  }
  
  hasNumber(): boolean {
    return /\d/.test(this.newPassword || '');
  }
  
  hasSpecialChar(): boolean {
    return /[@$!%*?&]/.test(this.newPassword || '');
  }
}