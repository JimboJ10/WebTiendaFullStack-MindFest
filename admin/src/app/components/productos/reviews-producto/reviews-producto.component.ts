import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ProductoService } from '../../../services/producto.service';
import { GLOBAL } from '../../../services/GLOBAL';

declare var iziToast: any;

@Component({
  selector: 'app-reviews-producto',
  templateUrl: './reviews-producto.component.html',
  styleUrls: ['./reviews-producto.component.css']
})
export class ReviewsProductoComponent implements OnInit {

  productoid: any;
  producto: any = {};
  url: string;
  public page = 1;
  public pageSize = 3;
  reviews: Array<any> = [];
  rating: number = 0;
  starCount: number[] = [0, 0, 0, 0, 0];
  token: string;

  constructor(
    private _route: ActivatedRoute,
    private _productoService: ProductoService,
    private _router: Router
  ) {
    this.url = GLOBAL.url;
    this.token = localStorage.getItem('token') || '';
    
    if (!this.token) {
      this._router.navigate(['/login']);
    }
  }
  
  ngOnInit(): void {
    this._route.params.subscribe(
      params => {
        this.productoid = params['id'];
        this.obtenerProducto(this.productoid);
        this.obtenerResenas(this.productoid);
      }
    );
  }

  obtenerResenas(productoid: number): void {
    this._productoService.ObtenerReviewProductoPublico(productoid, this.token).subscribe(
      response => {
        this.reviews = response.reviews || [];
        this.rating = response.rating || 0;
        this.starCount = response.starCount || [0, 0, 0, 0, 0];
        console.log('Reseñas cargadas:', this.reviews);
      },
      error => {
        console.error('Error al obtener las reseñas:', error);
        iziToast.error({
          title: 'Error',
          message: 'Error al cargar las reseñas',
          position: 'topRight'
        });
      }
    );
  }

  obtenerProducto(id: string): void {
    this._productoService.obtenerProducto(id, this.token).subscribe(
      response => {
        if (response) {
          this.producto = response;
          console.log('Producto cargado:', this.producto);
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
        console.error('Error al obtener producto:', error);
        iziToast.error({
          title: 'ERROR',
          message: 'Error al cargar el producto',
          position: 'topRight'
        });
        this._router.navigate(['/panel/productos']);
      }
    );
  }
}