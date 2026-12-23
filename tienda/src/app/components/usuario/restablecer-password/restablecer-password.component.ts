import { validPassword } from '../../../services/password-policy';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ClienteService } from '../../../services/cliente.service';

declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-restablecer-password',
  templateUrl: './restablecer-password.component.html',
  styleUrl: './restablecer-password.component.css'
})
export class RestablecerPasswordComponent implements OnInit{

  token: string = '';
  newPassword: string = '';
  confirmPassword: string = '';
  showPassword = false;
  showConfirmPassword = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private clienteService: ClienteService
  ) { }

  validarPassword(password: string): boolean {
    return validPassword(password);
  }

  ngOnInit() {
    this.token = this.route.snapshot.queryParams['token'];
    if (!this.token) {
      this.router.navigate(['/login']);
    }
  }

  onSubmit() {
    if (!this.validarPassword(this.newPassword)) {
      iziToast.error({
        title: 'ERROR',
        titleColor: '#FF0000',
        color: '#FFF',
        class: 'text-danger',
        position: 'topRight',
        message: 'Usa de 8 a 128 caracteres con mayúscula, minúscula, número y símbolo.'
      });
      return;
    }

    if (this.newPassword !== this.confirmPassword) {
      iziToast.error({
        title: 'ERROR',
        titleColor: '#FF0000',
        color: '#FFF',
        class: 'text-danger',
        position: 'topRight',
        message: 'Las contraseñas no coinciden'
      });
      return;
    }

    this.clienteService.resetPassword(this.token, this.newPassword).subscribe({
      next: () => {
        iziToast.success({
          title: 'Éxito',
          message: 'Contraseña actualizada correctamente',
          position: 'topRight'
        });
        this.router.navigate(['/login']);
      },
      error: (error) => {
        iziToast.error({
          title: 'Error',
          message: error.error.message || 'Error al restablecer la contraseña',
          position: 'topRight'
        });
      }
    });
  }

  togglePasswordVisibility(field: string) {
    if (field === 'password') {
      this.showPassword = !this.showPassword;
    } else {
      this.showConfirmPassword = !this.showConfirmPassword;
    }
  }
}
