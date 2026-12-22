import { signOut } from '../../../auth.interceptor';
import { Component, OnInit } from '@angular/core';
import { ClienteService } from '../../../services/cliente.service';

declare var iziToast: any;

@Component({
  selector: 'app-doble-factor',
  templateUrl: './doble-factor.component.html',
  styleUrls: ['./doble-factor.component.css']
})
export class DobleFactorComponent implements OnInit{
  async cerrarTodas(): Promise<void> {
    if (!window.confirm('¿Cerrar la sesión en todos tus dispositivos?')) return;
    try {
      await signOut(true);
      location.replace('/login');
    } catch { window.alert('No se pudieron cerrar todas las sesiones. Vuelve a iniciar sesión.'); }
  }

  qrCode: string = '';
  twoFactorEnabled: boolean = false;
  verificationCode: string = '';
  showQR: boolean = false;
  
  constructor(private clienteService: ClienteService) {}
  
  ngOnInit() {
    this.verificarEstado2FA();
  }
  
  verificarEstado2FA() {
    const email = localStorage.getItem('email');
    if (email) {
      this.clienteService.obtenerEstado2FA(email).subscribe(
        response => {
          this.twoFactorEnabled = response.enabled;
        }
      );
    }
  }

  configurar2FA() {
    const email = localStorage.getItem('email');
    if (email) {
      this.clienteService.configurar2FA(email).subscribe(
        response => {
          this.qrCode = response.qrCode;
          this.showQR = true;
        },
        error => {
          iziToast.error({
            title: 'Error',
            message: 'Error al configurar 2FA'
          });
        }
      );
    }
  }

  verificarYActivar2FA() {
    if (this.verificationCode && this.verificationCode.length === 6) {
      // Verifica el código con el backend
      this.clienteService.verificar2FA(this.verificationCode).subscribe(
        response => {
          if (response.success) {
            const email = localStorage.getItem('email');
            if (email) {
              // Activa 2FA en la cuenta del usuario
              this.clienteService.cambiarEstado2FA(email, true).subscribe(
                () => {
                  this.twoFactorEnabled = true;
                  this.showQR = false;
                  this.verificationCode = ''; // Limpia el código después de verificar
                  iziToast.success({
                    title: 'Éxito',
                    message: '2FA activado correctamente',
                    position: 'topRight'
                  });
                }
              );
            }
          }
        },
        error => {
          iziToast.error({
            title: 'Error',
            message: 'Código de verificación incorrecto'
          });
          this.verificationCode = ''; // Limpia el código en caso de error
        }
      );
    }
  }

  desactivar2FA() {
    const email = localStorage.getItem('email');
    if (email) {
      const code = window.prompt('Ingresa el código de seis dígitos de tu aplicación de autenticación');
      if (!code) return;
      this.clienteService.cambiarEstado2FA(email, false, code).subscribe(
        () => {
          this.twoFactorEnabled = false;
          iziToast.success({
            title: 'Éxito',
            message: '2FA desactivado correctamente'
          });
        },
        () => iziToast.error({ title: 'Error', message: 'No se pudo verificar el código' })
      );
    }
  }

}
