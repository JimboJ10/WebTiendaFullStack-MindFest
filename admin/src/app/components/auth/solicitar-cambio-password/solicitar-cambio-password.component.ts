import { sessionMarker } from '../../../auth.interceptor';
import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { AdminService } from '../../../services/admin.service';

declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-solicitar-cambio-password',
  templateUrl: './solicitar-cambio-password.component.html',
  styleUrls: ['./solicitar-cambio-password.component.css']
})
export class SolicitarCambioPasswordComponent implements OnInit {
  
  public email: string = '';
  public loading: boolean = false;
  public submitted: boolean = false;

  constructor(
    private adminService: AdminService,
    private router: Router
  ) {}

  ngOnInit(): void {
    // Si ya está logueado, redirigir al dashboard
    if (sessionMarker()) {
      this.router.navigate(['/dashboard']);
    }
  }

  solicitarRestablecimiento(form: any): void {
    if (form.valid) {
      this.loading = true;
      this.submitted = false;

      this.adminService.solicitarRestablecimiento(this.email).subscribe({
        next: (response) => {
          this.loading = false;
          this.submitted = true;

          iziToast.success({
            title: '¡Email Enviado!',
            message: response.message || 'Revisa tu bandeja de entrada',
            position: 'topRight',
            timeout: 8000
          });

          // Opcional: redirigir al login después de unos segundos
          setTimeout(() => {
            this.router.navigate(['/login']);
          }, 5000);
        },
        error: (error) => {
          this.loading = false;
          console.error('Error al solicitar restablecimiento:');
          
          let errorMessage = 'Error al procesar la solicitud';
          if (error.status === 404) {
            errorMessage = 'No se encontró una cuenta de administrador con este email';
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
      iziToast.warning({
        title: 'Formulario inválido',
        message: 'Por favor, ingresa un email válido',
        position: 'topRight'
      });
    }
  }

  volverAlLogin(): void {
    this.router.navigate(['/login']);
  }
}