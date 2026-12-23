import { Component } from '@angular/core';
import { beginSecondFactor, endSecondFactor } from '../../../../../shared/second-factor';
import { ClienteService } from '../../services/cliente.service';
import { Router } from '@angular/router';

declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css']
})
export class LoginComponent {
  user: any = {};
  showPassword = false; 

  constructor(private clienteService: ClienteService, private router: Router) {}

  ngOnInit(): void { endSecondFactor(); }

  login(loginForm: { valid: any; }) {
    // Validar campos vacíos
    if (!this.user.email || !this.user.password) {
      iziToast.error({
        title: 'Error',
        message: 'Por favor complete todos los campos',
        position: 'topRight'
      });
      return;
    }

    if (loginForm.valid) {
      this.clienteService.login({ 
        email: this.user.email, 
        password: this.user.password 
      }).subscribe({
        next: (response) => {
          if (response.requiresTwoFactor) {
            beginSecondFactor();
            this.user.password = '';
            this.router.navigate(['/verify-2fa']);
            return;
          }

          // El interceptor mantiene los datos de presentación.
          iziToast.success({
            title: 'Éxito',
            message: 'Sesión iniciada correctamente',
            position: 'topRight'
          });
          
          this.router.navigate(['/inicio']);
        },
        error: (error) => {
          console.error('Error en login:');

          this.user.password = '';
          iziToast.error({
            title: 'Error', position: 'topRight',
            message: error.status === 429 ? 'Demasiados intentos. Espera unos minutos.' : 'Correo o contraseña incorrectos'
          });
        }
      });
    }
}

  togglePasswordVisibility() {
    this.showPassword = !this.showPassword; // Alterna entre mostrar y ocultar la contraseña
  }
}
