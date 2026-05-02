import { Component } from '@angular/core';
import { ClienteService } from '../../services/cliente.service';
import { Router } from '@angular/router';

declare var iziToast: any;

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css']
})
export class LoginComponent {
  user: any = {};
  showPassword = false; 

  constructor(private clienteService: ClienteService, private router: Router) {}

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
          console.log('Respuesta del login:', response); // Para debug

          if (response.requiresTwoFactor) {
            sessionStorage.setItem('temp_email', this.user.email);
            sessionStorage.setItem('temp_password', this.user.password);
            this.router.navigate(['/verify-2fa']);
            return;
          }
          
          // CORREGIR: Extraer el usuarioid de la respuesta correcta
          const usuarioid = response.usuario?.usuarioid || response.usuarioid;
          const nombres = response.usuario?.nombres || response.nombres;
          const email = response.usuario?.email || response.email;
          const rol = response.usuario?.rol || response.rol;
          
          console.log('Datos extraídos:', { usuarioid, nombres, email, rol }); // Para debug
          
          // Guardar en localStorage con los nombres correctos
          localStorage.setItem('token', response.token);
          localStorage.setItem('authToken', response.token);
          localStorage.setItem('usuarioid', usuarioid.toString()); // IMPORTANTE: Convertir a string
          localStorage.setItem('rol', rol);
          localStorage.setItem('nombres', nombres);
          localStorage.setItem('email', email);
          
          console.log('Datos guardados en localStorage:', {
            usuarioid: localStorage.getItem('usuarioid'),
            nombres: localStorage.getItem('nombres'),
            rol: localStorage.getItem('rol')
          }); // Para debug
          
          // Mostrar mensaje de éxito
          iziToast.success({
            title: 'Éxito',
            message: `Bienvenido ${nombres}`,
            position: 'topRight'
          });
          
          this.router.navigate(['/inicio']);
        },
        error: (error) => {
          console.error('Error en login:', error);
          
          // Mensajes específicos según el error
          if (error.error?.error === 'Usuario no encontrado') {
            iziToast.error({
              title: 'Error',
              message: 'El correo electrónico ingresado no está registrado',
              position: 'topRight'
            });
          } else if (error.error?.error === 'Credenciales incorrectas') {
            iziToast.error({
              title: 'Error', 
              message: 'La contraseña ingresada es incorrecta',
              position: 'topRight'
            });
          } else if (error.error?.error?.includes('inactiv')) {
            iziToast.error({
              title: 'Cuenta Inactiva',
              message: error.error.error,
              position: 'topRight'
            });
          } else {
            iziToast.error({
              title: 'Error',
              message: 'Ocurrió un error al iniciar sesión',
              position: 'topRight'
            });
          }
        }
      });
    }
}

  togglePasswordVisibility() {
    this.showPassword = !this.showPassword; // Alterna entre mostrar y ocultar la contraseña
  }
}