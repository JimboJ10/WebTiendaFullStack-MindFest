import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ProductoService } from '../../../services/producto.service';

declare var iziToast: any;
declare var jQuery: any;
declare var $: any;

@Component({
  selector: 'app-create-producto',
  templateUrl: './create-producto.component.html',
  styleUrls: ['./create-producto.component.css']
})
export class CreateProductoComponent implements OnInit{

  producto: any = {
    categoria: "",
    proveedor: "", // 🆕 Agregar proveedor
  };
  categorias: any[] = [];
  proveedores: any[] = []; // 🆕 Lista de proveedores
  imgSelect: any | ArrayBuffer = 'assets/img/01.jpg';
  file: File | undefined;
  config: any = {};
  token: string;
  loadingData = false; // 🆕 Estado de carga

  constructor(private _productoService: ProductoService, private _router: Router) {
    this.config = {
      height: 500
    };
    this.token = localStorage.getItem('token') || '';
    
    if (!this.token) {
      this._router.navigate(['/login']);
    }
  }

  ngOnInit(): void {
    this.loadingData = true;
    this.cargarDatosIniciales();
  }

  // 🆕 Método para cargar datos iniciales
  cargarDatosIniciales(): void {
    // Cargar categorías y proveedores en paralelo
    Promise.all([
      this.cargarCategorias(),
      this.cargarProveedores()
    ]).then(() => {
      this.loadingData = false;
    }).catch(error => {
      console.error('Error al cargar datos iniciales:', error);
      this.loadingData = false;
      iziToast.error({
        title: 'Error',
        message: 'Error al cargar los datos iniciales',
        position: 'topRight'
      });
    });
  }

  cargarCategorias(): Promise<any> {
    return new Promise((resolve, reject) => {
      this._productoService.obtenerCategorias(this.token).subscribe(
        response => {
          this.categorias = response;
          console.log('✅ Categorías cargadas:', this.categorias.length);
          resolve(response);
        },
        error => {
          console.error('❌ Error al cargar categorías:', error);
          reject(error);
        }
      );
    });
  }

  // 🆕 Método para cargar proveedores
  cargarProveedores(): Promise<any> {
    return new Promise((resolve, reject) => {
      this._productoService.obtenerProveedoresActivos(this.token).subscribe(
        response => {
          this.proveedores = response;
          console.log('✅ Proveedores cargados:', this.proveedores.length);
          resolve(response);
        },
        error => {
          console.error('❌ Error al cargar proveedores:', error);
          reject(error);
        }
      );
    });
  }

  registro(registroForm: any) {
    if (registroForm.valid) {
      if (this.file) {
        if (!this.producto.proveedor) {
          iziToast.warning({
            title: 'Advertencia',
            message: 'Debe seleccionar un proveedor',
            position: 'topRight'
          });
          return;
        }

        console.log('📦 Datos a enviar:', this.producto);
        console.log('📄 Archivo:', this.file);
        
        this._productoService.registrarProducto(this.producto, this.file, this.token).subscribe(
          response => {
            console.log('✅ Respuesta del servidor:', response);
            iziToast.success({
              title: 'Éxito',
              message: response.message || 'Producto registrado correctamente',
              position: 'topRight'
            });
            this._router.navigate(['/panel/productos']);
          },
          error => {
            console.error('❌ Error al registrar producto:', error);
            let mensaje = 'Error en el servidor';
            
            if (error.error && error.error.error) {
              mensaje = error.error.error;
            } else if (error.message) {
              mensaje = error.message;
            }
            
            iziToast.error({
              title: 'Error',
              message: mensaje,
              position: 'topRight'
            });
          }
        );
      } else {
        iziToast.warning({
          title: 'Advertencia',
          message: 'Debe seleccionar una imagen para la portada',
          position: 'topRight'
        });
      }
    } else {
      iziToast.warning({
        title: 'Advertencia',
        message: 'Complete todos los campos requeridos',
        position: 'topRight'
      });
      
      $('#input-portada').text('Seleccionar imagen');
      this.imgSelect = 'assets/img/01.jpg';
      this.file = undefined;
    }
  }

  fileChangeEvent(event: any): void {
    var file;
    if (event.target.files && event.target.files[0]) {
      file = <File>event.target.files[0];
      console.log('📁 Archivo seleccionado:', file);
    } else {
      iziToast.warning({
        title: 'Advertencia',
        message: 'No hay imagen seleccionada',
        position: 'topRight'
      });
      return;
    }

    if (file!.size <= 4000000) {
      const tiposPermitidos = ['image/png', 'image/webp', 'image/jpg', 'image/gif', 'image/jpeg'];
      
      if (tiposPermitidos.includes(file?.type || '')) {
        const reader = new FileReader();
        reader.onload = e => this.imgSelect = reader.result;
        reader.readAsDataURL(file!);
        $('#input-portada').text(file!.name);
        this.file = file!;
        
        console.log('✅ Imagen válida seleccionada:', file!.name);
      } else {
        iziToast.error({
          title: 'Error',
          message: 'El archivo debe ser una imagen válida (PNG, JPG, JPEG, GIF, WEBP)',
          position: 'topRight'
        });
        $('#input-portada').text('Seleccionar imagen');
        this.imgSelect = 'assets/img/01.jpg';
        this.file = undefined;
      }
    } else {
      iziToast.error({
        title: 'Error',
        message: 'La imagen no puede superar los 4MB',
        position: 'topRight'
      });
      $('#input-portada').text('Seleccionar imagen');
      this.imgSelect = 'assets/img/01.jpg';
      this.file = undefined;
    }
  }
}