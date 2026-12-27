import { sessionMarker } from '../../../auth.interceptor';
import { Component, OnInit, ViewChild } from '@angular/core';
import { TinymceComponent } from 'ngx-tinymce';
import { ActivatedRoute, Router } from '@angular/router';
import { GLOBAL } from '../../../services/GLOBAL';
import { ProductoService } from '../../../services/producto.service';

declare var iziToast: any;
declare var jQuery: any;
declare var $: any;

@Component({
  standalone: false,
  selector: 'app-update-producto',
  templateUrl: './update-producto.component.html',
  styleUrls: ['./update-producto.component.css']
})
export class UpdateProductoComponent implements OnInit {

  producto: any = {
    categoria: ""
  };
  @ViewChild(TinymceComponent) private editor?: TinymceComponent;
  config: any = {};
  categorias: any[] = [];
  imgSelect: any | ArrayBuffer = 'assets/img/01.jpg';
  productoid: any;
  url: string;
  file: File | undefined;
  token: string;

  constructor(
    private _route: ActivatedRoute,
    private _productoService: ProductoService,
    private _router: Router
  ) {
    this.config = {
      height: 500
    };
    this.url = GLOBAL.url;
    this.token = sessionMarker() || '';
    
    if (!this.token) {
      this._router.navigate(['/login']);
    }
  }

  ngOnInit(): void {
    this._route.params.subscribe(
      params => {
        this.productoid = params['id'];
        this.obtenerProducto(this.productoid);
      }
    );
    this.obtenerCategorias();
  }

  obtenerProducto(id: string): void {
    this._productoService.obtenerProducto(id, this.token).subscribe(
      response => {
        if (response) {
          this.producto = { ...response, stockInicial: response.stock };
          this.producto.categoria = response.categoriaid.toString();
          this.imgSelect = `${this.url}obtener_portada/${response.portada.split('/').pop()}`;

        } else {
          iziToast.error({
            title: 'Error',
            message: 'Producto no encontrado',
            position: 'topRight'
          });
          this._router.navigate(['/panel/productos']);
        }
      },
      error => {
        console.error('Error al obtener producto:');
        iziToast.error({
          title: 'ERROR',
          message: 'Error al cargar el producto',
          position: 'topRight'
        });
        this._router.navigate(['/panel/productos']);
      }
    );
  }

  actualizar(actualizarForm: any): void {
    if (actualizarForm.valid) {
      this._productoService.actualizarProducto(this.productoid, this.producto, this.file, this.token).subscribe(
        response => {
          iziToast.success({
            title: 'SUCCESS',
            message: 'Producto actualizado correctamente',
            position: 'topRight'
          });
          // TinyMCE cancela el autocompletado en remove, antes del off de ngx-tinymce.
          this.editor?.instance?.remove();
          this._router.navigate(['/panel/productos']);
        },
        error => {
          console.error('Error al actualizar:');
          iziToast.error({
            title: 'ERROR',
            message: 'Error al actualizar el producto',
            position: 'topRight'
          });
        }
      );
    } else {
      iziToast.warning({
        title: 'Advertencia',
        message: 'Complete todos los campos requeridos',
        position: 'topRight'
      });
    }
  }

  obtenerCategorias(): void {
    this._productoService.obtenerCategorias(this.token).subscribe(
      response => {
        this.categorias = response;
      },
      error => {
        console.error('Error al obtener categorías:');
      }
    );
  }

  fileChangeEvent(event: any): void {
    var file;
    if (event.target.files && event.target.files[0]) {
      file = <File>event.target.files[0];
    } else {
      iziToast.warning({
        title: 'Advertencia',
        message: 'No hay imagen seleccionada',
        position: 'topRight'
      });
      return;
    }

    if (file!.size <= 4000000) {
      if (file?.type == 'image/png' || file?.type == 'image/webp' || file?.type == 'image/jpg' || file?.type == 'image/gif' || file?.type == 'image/jpeg') {
        const reader = new FileReader();
        reader.onload = e => this.imgSelect = reader.result;
        reader.readAsDataURL(file!);
        $('#input-portada').text(file!.name);
        this.file = file!;
      } else {
        iziToast.error({
          title: 'Error',
          message: 'El archivo debe ser una imagen válida',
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
