import { Component, OnInit } from '@angular/core';
import { GLOBAL } from '../../../../services/GLOBAL';
import { ClienteService } from '../../../../services/cliente.service';
import { ActivatedRoute } from '@angular/router';

declare var iziToast: any;

@Component({
  selector: 'app-detalle-orden',
  templateUrl: './detalle-orden.component.html',
  styleUrls: ['./detalle-orden.component.css']
})
export class DetalleOrdenComponent implements OnInit {
  
  ventaid: any;
  detalles: Array<any> = []; 
  url: string;
  load_data = true;
  orden: any = {};
  review: any = { estrellas: 0, comentario: '' };
  tempRating: number = 0;

  constructor(
    private _clienteService: ClienteService, 
    private _route: ActivatedRoute,
  ) {
    this.url = GLOBAL.url;
    this._route.params.subscribe(
      params => {
        this.ventaid = params['ventaid'];
      }
    );
  }

  ngOnInit(): void {
    this.obtenerDetallesOrden();
  }

  setTempRating(rating: number): void {
    this.tempRating = rating;
  }

  resetTempRating(): void {
    this.tempRating = 0;
  }

  setRating(rating: number): void {
    this.review.estrellas = rating;
  }

  obtenerDetallesOrden(): void {
    this._clienteService.obtenerDetallesVenta(this.ventaid).subscribe(
      response => {
        console.log('🔍 Respuesta del servidor (detalle orden):', response);
        
        if (response && response.length > 0) {
          this.orden = response[0];
          this.detalles = response.map((item: any) => {
            const resenaEmitida = localStorage.getItem(`resenaEmitida_${item.productoid}`);
            return {
              ...item,
              resenaEmitida: resenaEmitida === 'true'
            };
          });
          
          // 🎯 Calcular totales correctamente
          this.calcularTotales();
          
          this.load_data = false;
          
          console.log('✅ Orden cargada:', {
            ventaid: this.ventaid,
            tiene_promocion: this.orden.tiene_promocion,
            descuento_promocion: this.orden.descuento_promocion,
            codigo_promocion: this.orden.codigo_promocion,
            subtotal_productos: this.orden.subtotal_productos,
            total_final: this.orden.total_final
          });
        }
      },
      error => {
        console.error('❌ Error al obtener los detalles de la venta', error);
        this.load_data = false;
        
        iziToast.error({
          title: 'Error',
          message: 'No se pudieron cargar los detalles de la orden',
          position: 'topRight'
        });
      }
    );
  }

  // 🎯 Método para calcular totales correctamente
  calcularTotales(): void {
    if (!this.detalles || this.detalles.length === 0) return;
    
    // Calcular subtotal de productos
    const subtotalProductos = this.detalles.reduce((sum, item) => 
      sum + parseFloat(item.subtotal_detalle || 0), 0
    );
    
    // Asegurar que los valores numéricos estén correctos
    this.orden.subtotal_productos = subtotalProductos;
    this.orden.descuento_promocion = parseFloat(this.orden.descuento_promocion) || 0;
    this.orden.envioprecio = parseFloat(this.orden.envioprecio) || 0;
    this.orden.total_final = parseFloat(this.orden.subtotal) || 0;
    this.orden.tiene_promocion = this.orden.descuento_promocion > 0;
    
    console.log('📊 Totales calculados:', {
      subtotal_productos: this.orden.subtotal_productos,
      descuento_promocion: this.orden.descuento_promocion,
      envioprecio: this.orden.envioprecio,
      total_final: this.orden.total_final,
      tiene_promocion: this.orden.tiene_promocion
    });
  }

  // 🎯 Método helper para obtener el ahorro en porcentaje
  obtenerPorcentajeAhorro(): number {
    if (!this.orden.tiene_promocion) return 0;
    const ahorro = this.orden.descuento_promocion;
    return Math.round((ahorro / this.orden.subtotal_productos) * 100);
  }

  // 🎯 Método helper para obtener el ahorro en dinero
  obtenerAhorroEnDinero(): number {
    return this.orden.descuento_promocion || 0;
  }

  emitirResena(productoid: string, modal: any): void {
    if (this.review.estrellas === 0 || this.review.comentario.trim() === '') {
      iziToast.error({
        title: 'Error',
        message: 'Debe proporcionar una calificación y un comentario',
        position: 'topRight'
      });
      return;
    }

    const data = {
      productoid,
      usuarioid: this.orden.usuarioid,
      ventaid: this.ventaid,
      estrellas: this.review.estrellas,
      comentario: this.review.comentario
    };

    this._clienteService.emitirReviewProductoCliente(data).subscribe(
      response => {
        iziToast.success({
          title: 'Éxito',
          message: 'Reseña emitida correctamente',
          position: 'topRight'
        });
        this.review = { estrellas: 0, comentario: '' };
        modal.hide();
        this.detalles = this.detalles.map(item => {
          if (item.productoid === productoid) {
            localStorage.setItem(`resenaEmitida_${productoid}`, 'true');
            return { ...item, resenaEmitida: true };
          }
          return item;
        });
      },
      error => {
        console.error('Error al emitir la reseña', error);
        iziToast.error({
          title: 'Error',
          message: 'No se pudo emitir la reseña',
          position: 'topRight'
        });
      }
    );
  }

  obtenerResenas(productoid: string): void {
    this._clienteService.obtenerReviewProductoCliente(productoid).subscribe(
      response => {
        console.log('Reseñas obtenidas:', response);
      },
      error => {
        console.error('Error al obtener las reseñas', error);
      }
    );
  }
}