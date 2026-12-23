import { sessionMarker } from '../../../auth.interceptor';
import { clearRecoveryLink, recoveryToken } from '../../../../../../shared/recovery-link';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AdminService } from '../../../services/admin.service';

declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-restablecer-password',
  templateUrl: './restablecer-password.component.html',
  styleUrls: ['./restablecer-password.component.css']
})
export class RestablecerPasswordComponent implements OnInit {
  
  public token: string = '';
  public newPassword: string = '';
  public confirmPassword: string = '';
  public loading: boolean = false;
  public tokenValido: boolean = false;
  public passwordReset: boolean = false;
  public passwordStrength: any = { valid: false, errors: [] };
  public showPassword: boolean = false;
  public showConfirmPassword: boolean = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private adminService: AdminService
  ) {}

  ngOnInit(): void {
    this.route.fragment.subscribe(fragment => {
      this.token = recoveryToken(fragment);
      if (this.token) {
        this.tokenValido = true;
      } else {
        iziToast.error({
          title: 'Token inválido',
          message: 'El enlace de restablecimiento no es válido',
          position: 'topRight'
        });
        this.router.navigate(['/login'], {replaceUrl:true});
      }
    });

    // Si ya está logueado, redirigir
    if (sessionMarker()) {
      this.router.navigate(['/dashboard'], {replaceUrl:true});
    }
  }

  onPasswordChange(): void {
    this.passwordStrength = this.adminService.validarPasswordSegura(this.newPassword);
  }

  restablecerPassword(form: any): void {
    if (this.loading || !this.token) return;
    if (form.valid && this.passwordsMatch() && this.passwordStrength.valid) {
      this.loading = true;

      this.adminService.restablecerPassword(this.token, this.newPassword).subscribe({
        next: (response) => {
          this.loading = false;
          this.passwordReset = true;
          this.token = this.newPassword = this.confirmPassword = '';
          clearRecoveryLink(window);

          iziToast.success({
            title: '¡Contraseña actualizada!',
            message: response.message || 'Tu contraseña ha sido restablecida exitosamente',
            position: 'topRight',
            timeout: 8000
          });

          // Redirigir al login después de 3 segundos
          setTimeout(() => {
            this.router.navigate(['/login'], {replaceUrl:true});
          }, 3000);
        },
        error: (error) => {
          this.loading = false;
          console.error('Error al restablecer contraseña:');
          
          let errorMessage = 'Error al restablecer la contraseña';
          if (error.status === 401) {
            errorMessage = error.error?.error || 'El enlace ha expirado o no es válido';
            // Si el token expiró, redirigir a solicitar nuevo enlace
            setTimeout(() => {
              this.router.navigate(['/solicitar-cambio-password'], {replaceUrl:true});
            }, 3000);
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

  togglePasswordVisibility(): void {
    this.showPassword = !this.showPassword;
  }

  toggleConfirmPasswordVisibility(): void {
    this.showConfirmPassword = !this.showConfirmPassword;
  }

  private markFormErrors(): void {
    if (!this.passwordsMatch()) {
      iziToast.warning({
        title: 'Contraseñas no coinciden',
        message: 'Las contraseñas ingresadas no son iguales',
        position: 'topRight'
      });
    } else if (!this.passwordStrength.valid) {
      iziToast.warning({
        title: 'Contraseña débil',
        message: 'La contraseña no cumple con los requisitos de seguridad',
        position: 'topRight'
      });
    }
  }

  irAlLogin(): void {
    this.router.navigate(['/login'], {replaceUrl:true});
  }

  hasLowercase(password: string): boolean {
    return /[a-z]/.test(password);
  }

  hasUppercase(password: string): boolean {
    return /[A-Z]/.test(password);
  }

  hasNumber(password: string): boolean {
    return /\d/.test(password);
  }

  hasSpecialChar(password: string): boolean {
    return /[@$!%*?&]/.test(password);
  }
}
