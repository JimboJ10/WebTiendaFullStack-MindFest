import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ClienteService } from '../../services/cliente.service';

declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-verificar-doble-factor',
  templateUrl: './verificar-doble-factor.component.html',
  styleUrls: ['./verificar-doble-factor.component.css']
})
export class VerificarDobleFactorComponent implements OnInit {
  twoFactorCode: string = '';
  email: string = '';

  constructor(
    private clienteService: ClienteService,
    private router: Router
  ) {}

  ngOnInit() {
    this.email = sessionStorage.getItem('temp_email') || '';

    if (!this.email) {
      this.router.navigate(['/login']);
    }
  }

  get codigoValido(): boolean {
    return /^(?:[0-9]{6}|[a-f0-9]{20})$/i.test(this.twoFactorCode);
  }

  verifyCode() {
    if (this.codigoValido) {
      const loginData = {
        email: this.email,
        twoFactorCode: this.twoFactorCode
      };

      this.clienteService.login(loginData).subscribe({
        next: (response) => {

          sessionStorage.removeItem('temp_email');

          this.router.navigate(['/inicio']);
        },
        error: (error) => {
          console.error('Error en verificación:');
          iziToast.error({
            title: 'Error',
            message: 'Código incorrecto',
            position: 'topRight'
          });
          this.twoFactorCode = '';
        }
      });
    }
  }
}
