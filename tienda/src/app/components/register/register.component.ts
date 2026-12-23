import { validPassword } from '../../services/password-policy';
import { Component, OnInit } from '@angular/core';
import { ClienteService } from '../../services/cliente.service';
import { Router } from '@angular/router';

declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-register',
  templateUrl: './register.component.html',
  styleUrls: ['./register.component.css']
})
export class RegisterComponent implements OnInit {
  newUser: any = {};
  showPassword = false; 
  paises: Array<any> = [];

  constructor(private clienteService: ClienteService, private router: Router) {}

  ngOnInit(): void {
    this.cargarPaises();
  }

  validarPassword(password: string): boolean {
    return validPassword(password);
  }

  cargarPaises() {
    this.clienteService.obtenerPaises().subscribe(
      response => {
        this.paises = response;
      },
      error => {

      }
    );
  }

  register(registerForm: { valid: any; }) {
    if (registerForm.valid) {
      if (!this.validarPassword(this.newUser.password)) {
        iziToast.show({
          title: 'ERROR',
          titleColor: '#FF0000',
          color: '#FFF',
          class: 'text-danger',
          position: 'topRight',
          message: 'Usa de 8 a 128 caracteres con mayúscula, minúscula, número y símbolo.'
        });
        return;
      }
      this.clienteService.register(this.newUser).subscribe(
        response => {
          iziToast.show({
            title: 'Éxito',
            titleColor: '#1DC74C',
            color: '#FFF',
            class: 'text-success',
            position: 'topRight',
            message: 'Usuario registrado correctamente',
          });
          
          this.newUser = {};
          this.router.navigate(['/login']);
        },
        error => {
          iziToast.show({
            title: 'Error',
            titleColor: '#FF0000',
            color: '#FFF',
            class: 'text-danger',
            position: 'topRight',
            message: 'Ocurrió un error al registrar el usuario',
          });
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

  togglePasswordVisibility() {
    this.showPassword = !this.showPassword;
  }
}
