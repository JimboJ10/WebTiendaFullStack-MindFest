import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { GLOBAL } from './GLOBAL';

@Injectable({
  providedIn: 'root'
})
export class PromocionService {

  public url;

  constructor(private _http: HttpClient) { 
    this.url = GLOBAL.url;
  }

  private getHeaders(): HttpHeaders {
    const token = localStorage.getItem('token');
    
    if (!token) {
      console.warn('No hay token en localStorage');
    }
    
    return new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token ? `Bearer ${token}` : '' // Formato Bearer correcto
    });
  }

  // ======================== PROMOCIONES ========================
  
  listar_promociones(filtros: any = {}): Observable<any> {
    const params = new URLSearchParams();
    Object.keys(filtros).forEach(key => {
      if (filtros[key] !== null && filtros[key] !== undefined && filtros[key] !== '') {
        params.append(key, filtros[key]);
      }
    });
    
    return this._http.get(`${this.url}listar_promociones?${params.toString()}`, {
      headers: this.getHeaders()
    });
  }

  obtener_promocion(id: string): Observable<any> {
    return this._http.get(`${this.url}obtener_promocion/${id}`, {
      headers: this.getHeaders()
    });
  }

  crear_promocion(promocion: any): Observable<any> {
    return this._http.post(`${this.url}crear_promocion`, promocion, {
      headers: this.getHeaders()
    });
  }

  actualizar_promocion(id: string, promocion: any): Observable<any> {
    return this._http.put(`${this.url}actualizar_promocion/${id}`, promocion, {
      headers: this.getHeaders()
    });
  }

  eliminar_promocion(id: string): Observable<any> {
    return this._http.delete(`${this.url}eliminar_promocion/${id}`, {
      headers: this.getHeaders()
    });
  }

  obtener_estadisticas(filtros: any = {}): Observable<any> {
    const params = new URLSearchParams();
    Object.keys(filtros).forEach(key => {
      if (filtros[key] !== null && filtros[key] !== undefined && filtros[key] !== '') {
        params.append(key, filtros[key]);
      }
    });
    
    return this._http.get(`${this.url}estadisticas_promociones?${params.toString()}`, {
      headers: this.getHeaders()
    });
  }

  // ======================== DATOS PARA SELECTORES ========================

  obtener_categorias(): Observable<any> {
    return this._http.get(`${this.url}categorias`);
  }

  obtener_productos(): Observable<any> {
    return this._http.get(`${this.url}listar_productos`, {
      headers: this.getHeaders()
    });
  }

  obtener_clientes(): Observable<any> {
    return this._http.get(`${this.url}listar_clientes/null`, {
      headers: this.getHeaders()
    });
  }

  // ======================== RUTAS ADICIONALES ========================

  verificar_codigo(codigo: string): Observable<any> {
    return this._http.get(`${this.url}verificar_codigo/${codigo}`, {
      headers: this.getHeaders()
    });
  }

  obtener_historial_usos(id: string): Observable<any> {
    return this._http.get(`${this.url}historial_usos/${id}`, {
      headers: this.getHeaders()
    });
  }

  // ======================== MÉTODOS AUXILIARES ========================

  preparar_datos_exportacion(promociones: any[]): any[] {
    return promociones.map(promocion => ({
      'Código': promocion.codigo,
      'Nombre': promocion.nombre,
      'Descripción': promocion.descripcion || 'Sin descripción',
      'Tipo Descuento': this.getTipoDescuentoText(promocion.tipo_descuento),
      'Valor Descuento': promocion.valor_descuento,
      'Descuento Máximo': promocion.descuento_maximo || 'Sin límite',
      'Monto Mínimo': promocion.monto_minimo_compra,
      'Fecha Inicio': this.formatearFecha(promocion.fecha_inicio),
      'Fecha Fin': this.formatearFecha(promocion.fecha_fin),
      'Límite Usos': promocion.limite_usos || 'Ilimitado',
      'Usos Actuales': promocion.total_usos || 0,
      'Límite por Usuario': promocion.limite_por_usuario,
      'Estado': promocion.estado_promocion,
      'Activo': promocion.activo ? 'Sí' : 'No',
      'Visible Público': promocion.visible_publico ? 'Sí' : 'No',
      'Código Automático': promocion.codigo_automatico ? 'Sí' : 'No',
      'Creador': promocion.creador || 'Sistema',
      'Fecha Creación': this.formatearFecha(promocion.fecha_creacion)
    }));
  }

  private getTipoDescuentoText(tipo: string): string {
    switch (tipo) {
      case 'porcentaje': return 'Porcentaje';
      case 'monto_fijo': return 'Monto Fijo';
      case 'envio_gratis': return 'Envío Gratis';
      default: return tipo;
    }
  }

  private formatearFecha(fecha: string): string {
    if (!fecha) return 'N/A';
    return new Date(fecha).toLocaleDateString('es-ES');
  }
}