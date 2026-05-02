import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { AdminService } from '../../services/admin.service';

declare var iziToast: any;

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css']
})
export class LoginComponent implements OnInit {
  public user: any = {};
  public loading: boolean = false;

  constructor(private adminService: AdminService, private router: Router) {}

  ngOnInit(): void {
    // Limpiar datos temporales previos
    sessionStorage.removeItem('loginTemporal');
    
    // Verificar si ya está logueado
    const token = localStorage.getItem('token');
    if (token) {
      this.router.navigate(['/dashboard']);
    }
  }

  login(loginForm: { valid: any; }) {
    if (loginForm.valid) {
      this.loading = true;

      this.adminService.login(this.user).subscribe(
        response => {
          
          // Login exitoso SIN 2FA requerido
          if (response.success && !response.requiresTwoFactor) {
            this.loginExitoso(response);
          }
          // 2FA REQUERIDO - Redirigir a verificación
          else if (response.requiresTwoFactor) {
            this.manejar2FARequerido(response);
          }
          // Error en credenciales
          else {
            this.manejarErrorLogin('Credenciales inválidas');
          }
        },
        error => {
          console.error('❌ Error en login:', error);
          this.loading = false;
          
          if (error.status === 401) {
            this.manejarErrorLogin('Email o contraseña incorrectos');
          } else if (error.status === 423) {
            this.manejarErrorLogin('Cuenta bloqueada. Contacta al administrador');
          } else {
            this.manejarErrorLogin('Error de conexión. Inténtalo nuevamente');
          }
        }
      );
    } else {
      iziToast.show({
        title: 'Error',
        titleColor: '#FF0000',
        color: '#FFF',
        class: 'text-danger',
        position: 'topRight',
        message: 'Los datos del formulario no son válidos',
      });
    }
  }

  private loginExitoso(response: any): void {
    // Guardar token y datos de usuario
    localStorage.setItem('token', response.token);
    localStorage.setItem('authToken', response.token);
    localStorage.setItem('usuarioid', response.usuario.usuarioid);
    localStorage.setItem('rol', response.usuario.rol);

    this.loading = false;
    
    iziToast.success({
      title: '¡Bienvenido!',
      message: `Hola ${response.usuario.nombres}, sesión iniciada correctamente`,
      position: 'topRight'
    });

    // ✅ Redirigir según el rol del usuario
    const userRole = response.usuario.rol;
    if (userRole === 'Admin') {
      this.router.navigate(['/dashboard']);
    } else if (userRole === 'Encargado de Compras') {
      this.router.navigate(['/panel/proveedores']);
    } else {
      this.router.navigate(['/login']);
    }
  }

  private manejar2FARequerido(response: any): void {
    
    // Guardar datos temporales para la verificación 2FA
    const loginTemporal = {
      email: this.user.email,
      password: this.user.password,
      usuario: response.usuario,
      timestamp: Date.now(),
      intentos: 0
    };
    
    sessionStorage.setItem('loginTemporal', JSON.stringify(loginTemporal));
    
    this.loading = false;
    
    iziToast.info({
      title: 'Verificación 2FA',
      message: 'Se requiere autenticación de dos factores',
      position: 'topRight',
      timeout: 3000
    });

    // Redirigir a la página de verificación 2FA
    this.router.navigate(['/verificacion-2fa']);
  }

  private manejarErrorLogin(mensaje: string): void {
    this.loading = false;
    
    iziToast.show({
      title: 'Error',
      titleColor: '#FF0000',
      color: '#FFF',
      class: 'text-danger',
      position: 'topRight',
      message: mensaje,
    });
    
    // Limpiar contraseña por seguridad
    this.user.password = '';
  }
}