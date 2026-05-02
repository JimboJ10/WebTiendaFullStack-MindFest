import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { GLOBAL } from './GLOBAL';

@Injectable({
  providedIn: 'root'
})
export class PromocionService {
  private apiUrl = GLOBAL.url;

  constructor(private http: HttpClient) { }

  private getAuthHeaders(): HttpHeaders {
    const token = localStorage.getItem('authToken');
    return new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    });
  }

  // ======================== PROMOCIONES PÚBLICAS ========================
  
  listarPromocionesPublicas(): Observable<any> {
    return this.http.get(`${this.apiUrl}promociones_publicas`);
  }

  validarCodigoPromocion(codigo: string, carrito: any[], usuario_id?: string): Observable<any> {
    const data = {
      carrito: carrito,
      usuario_id: usuario_id
    };
    return this.http.post(`${this.apiUrl}validar_codigo/${codigo}`, data);
  }

  aplicarPromocionAutomatica(carrito: any[], usuario_id?: string): Observable<any> {
    const data = {
      carrito: carrito,
      usuario_id: usuario_id
    };
    return this.http.post(`${this.apiUrl}aplicar_automatica`, data);
  }

  // ======================== MÉTODOS AUXILIARES ========================

  calcularDescuentoLocal(promocion: any, totalCarrito: number): number {
    let descuento = 0;
    
    switch (promocion.tipo_descuento) {
      case 'porcentaje':
        descuento = totalCarrito * (promocion.valor_descuento / 100);
        if (promocion.descuento_maximo && descuento > promocion.descuento_maximo) {
          descuento = promocion.descuento_maximo;
        }
        break;
      case 'monto_fijo':
        descuento = promocion.valor_descuento;
        break;
      case 'envio_gratis':
        descuento = 0; // El descuento se aplica al envío, no al carrito
        break;
    }
    
    return Math.min(descuento, totalCarrito);
  }

  formatearTipoDescuento(tipo: string): string {
    switch (tipo) {
      case 'porcentaje': return 'Porcentaje';
      case 'monto_fijo': return 'Monto fijo';
      case 'envio_gratis': return 'Envío gratis';
      default: return tipo;
    }
  }

  estaPromocionVigente(fechaInicio: string, fechaFin: string): boolean {
    const ahora = new Date();
    const inicio = new Date(fechaInicio);
    const fin = new Date(fechaFin);
    return ahora >= inicio && ahora <= fin;
  }
}