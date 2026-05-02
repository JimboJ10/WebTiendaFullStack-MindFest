import { Component, OnInit } from '@angular/core';
import { ClienteService } from '../../../services/cliente.service';
import { Router } from '@angular/router';

declare var iziToast: any;
declare var jQuery: any;
declare var $: any;

@Component({
  selector: 'app-perfil',
  templateUrl: './perfil.component.html',
  styleUrl: './perfil.component.css'
})
export class PerfilComponent implements OnInit {

  cliente: any = {};
  clienteInicial: any = {};
  usuarioid: any;
  paises: Array<any> = [];
  mostrarValidacion: boolean = false;

  constructor(private clienteService: ClienteService, private router: Router) { }

  ngOnInit(): void {
    this.usuarioid = localStorage.getItem('usuarioid');
    this.obtenerCliente(this.usuarioid);
    this.cargarPaises();
  }

  cargarPaises() {
    this.clienteService.obtenerPaises().subscribe(
      response => {
        this.paises = response;
      },
      error => {
        console.log('Error al cargar países:', error);
      }
    );
  }

  obtenerCliente(id: string) {
    this.clienteService.obtenerClienteConRol(id).subscribe(
      (data: any) => {
        this.cliente = data;
        this.clienteInicial = { ...data };
        
        // 🆕 Mostrar notificación SOLO si no tiene DNI
        if (!this.cliente.dni || this.cliente.dni.trim() === '') {
          setTimeout(() => {
            iziToast.warning({
              title: 'Completa tu perfil',
              message: 'Te recomendamos registrar tu DNI para mejorar tu experiencia de compra',
              position: 'topRight',
              timeout: 8000,
              progressBar: true
            });
          }, 2000);
        } else {
          // 🎉 Mensaje de bienvenida si ya tiene DNI
          setTimeout(() => {
            iziToast.info({
              title: 'Perfil verificado',
              message: 'Tu información está completa. ¡Bienvenido de vuelta!',
              position: 'topRight',
              timeout: 4000,
              progressBar: true
            });
          }, 1000);
        }
      },
      (error: any) => {
        console.log(error);
        iziToast.show({
          title: 'Error',
          titleColor: '#FF0000',
          color: '#FFF',
          class: 'text-danger',
          position: 'topRight',
          message: 'Error al obtener los datos del cliente',
        });
      }
    );
  }

  hayCambios(): boolean {
    return JSON.stringify(this.cliente) !== JSON.stringify(this.clienteInicial);
  }

  // Validar DNI específicamente
  validarDNI(): boolean {
    if (!this.cliente.dni || this.cliente.dni.trim() === '') {
      return false;
    }
    
    // Validación básica: mínimo 8 caracteres, solo números, letras y guiones
    const dniPattern = /^[0-9A-Za-z\-]{8,20}$/;
    return dniPattern.test(this.cliente.dni.trim());
  }

  // Verificar si tiene DNI registrado
  tieneDNIRegistrado(): boolean {
    return this.cliente.dni && this.cliente.dni.trim() !== '' && this.cliente.dni.length >= 8;
  }

  // Obtener mensaje específico sobre el DNI
  obtenerMensajeDNI(): string {
    if (!this.cliente.dni || this.cliente.dni.trim() === '') {
      return 'DNI/Cédula requerido';
    } else if (this.cliente.dni.length < 8) {
      return 'DNI/Cédula muy corto (mínimo 8 caracteres)';
    } else if (!this.validarDNI()) {
      return 'Formato de DNI/Cédula inválido';
    }
    return '';
  }

  actualizar(actualizarForm: any) {
    this.mostrarValidacion = true;

    if (actualizarForm.valid) {
      // Validación específica del DNI
      if (!this.cliente.dni || this.cliente.dni.trim() === '') {
        iziToast.warning({
          title: 'DNI Requerido',
          message: 'Por favor, registra tu DNI o cédula de identidad para completar tu perfil',
          position: 'topRight',
          timeout: 5000
        });
        return;
      }

      if (!this.validarDNI()) {
        iziToast.error({
          title: 'DNI Inválido',
          message: 'Por favor, verifica que tu DNI/cédula tenga el formato correcto',
          position: 'topRight',
          timeout: 5000
        });
        return;
      }

      if (!this.hayCambios()) {
        iziToast.show({
          title: 'Sin cambios',
          titleColor: '#FF8C00',
          color: '#FFF',
          class: 'text-warning',
          position: 'topRight',
          message: 'No has realizado ningún cambio en tu perfil',
        });
        return;
      }

      // Verificar si es la primera vez que registra DNI
      const esPrimerDNI = (!this.clienteInicial.dni || this.clienteInicial.dni.trim() === '') && 
                          (this.cliente.dni && this.cliente.dni.trim() !== '');

      this.clienteService.actualizarCliente(this.usuarioid, this.cliente).subscribe(
        (data: any) => {
          if (esPrimerDNI) {
            iziToast.success({
              title: '🎉 ¡Excelente!',
              message: 'Perfil completado. Tu DNI ha sido registrado correctamente para futuras compras',
              position: 'topRight',
              timeout: 8000,
              progressBar: true
            });
          } else {
            iziToast.success({
              title: '✅ Éxito',
              message: 'Perfil actualizado correctamente',
              position: 'topRight',
              timeout: 4000
            });
          }
          
          // Actualizar localStorage si el nombre cambió
          if (this.cliente.nombres !== this.clienteInicial.nombres) {
            localStorage.setItem('nombres', this.cliente.nombres);
          }
          
          // Actualizar el cliente inicial para futuras comparaciones
          this.clienteInicial = { ...this.cliente };
          
          // Pequeño delay antes de redirigir
          setTimeout(() => {
            this.router.navigate(['/inicio']);
          }, 1500);
        },
        (error: any) => {
          console.log(error);
          iziToast.show({
            title: 'Error',
            titleColor: '#FF0000',
            color: '#FFF',
            class: 'text-danger',
            position: 'topRight',
            message: 'Error al actualizar el perfil',
          });
        }
      );
    } else {
      iziToast.show({
        title: 'Formulario incompleto',
        titleColor: '#FF0000',
        color: '#FFF',
        class: 'text-danger',
        position: 'topRight',
        message: 'Por favor, completa todos los campos requeridos incluyendo tu DNI',
      });
    }
  }
}