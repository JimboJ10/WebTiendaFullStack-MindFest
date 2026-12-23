import { signOut, currentProfile } from '../../../auth.interceptor';
import { HttpClient } from '@angular/common/http';
import { GLOBAL } from '../../../services/GLOBAL';
import { Component, OnInit } from '@angular/core';
import { ClienteService } from '../../../services/cliente.service';

declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-doble-factor',
  templateUrl: './doble-factor.component.html',
  styleUrls: ['./doble-factor.component.css']
})
export class DobleFactorComponent implements OnInit{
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

  qrCode: string = '';
  twoFactorEnabled: boolean = false;
  verificationCode: string = '';
  showQR: boolean = false;
  
  constructor(private http: HttpClient, private clienteService: ClienteService) {}
  
  ngOnInit(): void {
    this.listarSesiones();
    this.verificarEstado2FA();
  }
  
  verificarEstado2FA() {
    const email = currentProfile()?.email ?? null;
    if (email) {
      this.clienteService.obtenerEstado2FA(email).subscribe(
        response => {
          this.twoFactorEnabled = response.enabled;
        }
      );
    }
  }

  configurar2FA() {
    const email = currentProfile()?.email ?? null;
    if (email) {
      this.clienteService.configurar2FA(email, this.passwordActual, this.codigoActual).subscribe(
        response => {
          this.passwordActual = this.codigoActual = '';
          this.qrCode = response.qrCode;
          this.showQR = true;
        },
        error => {
          iziToast.error({
            title: 'Error',
            message: 'Revisa tu contraseña y, si ya tienes 2FA, usa un código nuevo'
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
            const email = currentProfile()?.email ?? null;
            if (email) {
              // Activa 2FA en la cuenta del usuario
              this.clienteService.cambiarEstado2FA(email, true).subscribe(
                result => {
                  this.respaldos = result.recoveryCodes;
                  this.listarSesiones();
                  this.qrCode = '';
                  this.twoFactorEnabled = true;
                  this.showQR = false;
                  this.verificationCode = ''; // Limpia el código después de verificar
                  iziToast.success({
                    title: 'Éxito',
                    message: '2FA activado correctamente',
                    position: 'topRight'
                  });
                }, () => iziToast.error({ message: 'Vuelve a configurar el segundo factor' })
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
    const email = currentProfile()?.email ?? null;
    if (email) {
      if (!window.confirm('¿Desactivar la autenticación en dos pasos?')) return;
      const call = this.clienteService.cambiarEstado2FA(email, false, this.codigoActual, this.passwordActual);
      this.passwordActual = this.codigoActual = '';
      call.subscribe(
        () => {
          this.twoFactorEnabled = false;
          this.respaldos = [];
          this.listarSesiones();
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
