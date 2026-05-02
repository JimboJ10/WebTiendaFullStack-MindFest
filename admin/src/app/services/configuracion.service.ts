import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { GLOBAL } from './GLOBAL';

@Injectable({
  providedIn: 'root'
})
export class ConfiguracionService {
  public url;

  constructor(private _http: HttpClient) {
    this.url = GLOBAL.url;
  }

  // ======================== CONFIGURACIONES ========================

  // Obtener todas las configuraciones por categoría
  obtener_configuraciones(categoria: string = 'todas', token: any): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });

    return this._http.get(this.url + 'configuracion/obtener_configuraciones/' + categoria, { headers: headers });
  }

  // Obtener categorías de configuración
  obtener_categorias_configuracion(token: any): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });

    return this._http.get(this.url + 'configuracion/obtener_categorias_configuracion', { headers: headers });
  }

  // Obtener configuración específica por clave
  obtener_configuracion_por_clave(clave: string, token: any): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });

    return this._http.get(this.url + 'configuracion/obtener_configuracion_clave/' + clave, { headers: headers });
  }

  // Actualizar configuraciones
  actualizar_configuraciones(data: any, token: any): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });

    return this._http.put(this.url + 'configuracion/actualizar_configuraciones', data, { headers: headers });
  }

  // Resetear configuración a valor por defecto
  resetear_configuracion(clave: string, token: any): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });

    return this._http.post(this.url + 'configuracion/resetear_configuracion/' + clave, {}, { headers: headers });
  }

  // Validar configuraciones
  validar_configuraciones(data: any, token: any): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });
  
    console.log('🌐 Enviando request de validación a:', this.url + 'configuracion/validar_configuraciones');
    console.log('📦 Data:', data);
    console.log('🔑 Headers:', headers);
  
    return this._http.post(this.url + 'configuracion/validar_configuraciones', data, { headers: headers });
  }

  // 🔧 CORREGIDO: Exportar configuraciones (separar JSON y CSV)
  exportar_configuraciones_json(categoria: string = 'todas', token: any): Observable<any> {
    let headers = new HttpHeaders({
      'Authorization': token
    });

    return this._http.get(this.url + 'configuracion/exportar_configuraciones/json/' + categoria, { 
      headers: headers
    });
  }

  exportar_configuraciones_csv(categoria: string = 'todas', token: any): Observable<string> {
    let headers = new HttpHeaders({
      'Authorization': token
    });

    return this._http.get(this.url + 'configuracion/exportar_configuraciones/csv/' + categoria, { 
      headers: headers,
      responseType: 'text'
    });
  }

  // ======================== NOTIFICACIONES ========================

  // Obtener mis notificaciones
  obtener_mis_notificaciones(solo_no_leidas: string = 'false', token: any): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });

    return this._http.get(this.url + 'configuracion/obtener_mis_notificaciones/' + solo_no_leidas, { headers: headers });
  }

  // Listar todas las notificaciones (admin)
  listar_notificaciones(tipo: string = '', categoria: string = '', token: any): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });

    let endpoint = 'configuracion/listar_notificaciones';
    if (tipo) endpoint += '/' + tipo;
    if (categoria) endpoint += '/' + categoria;

    return this._http.get(this.url + endpoint, { headers: headers });
  }

  // Crear notificación
  crear_notificacion(data: any, token: any): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });

    return this._http.post(this.url + 'configuracion/crear_notificacion', data, { headers: headers });
  }

  // Marcar notificación como leída
  marcar_notificacion_leida(notificacionid: any, token: any): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });

    return this._http.put(this.url + 'configuracion/marcar_notificacion_leida/' + notificacionid, {}, { headers: headers });
  }

  // Desactivar notificación
  desactivar_notificacion(notificacionid: any, token: any): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });

    return this._http.put(this.url + 'configuracion/desactivar_notificacion/' + notificacionid, {}, { headers: headers });
  }

  // ======================== POLÍTICAS DE PRECIOS ========================

  // Obtener políticas de precio
  obtener_politicas_precio(token: any): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });

    return this._http.get(this.url + 'configuracion/obtener_politicas_precio', { headers: headers });
  }

  // Crear política de precio
  crear_politica_precio(data: any, token: any): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });

    return this._http.post(this.url + 'configuracion/crear_politica_precio', data, { headers: headers });
  }

  // Actualizar política de precio
  actualizar_politica_precio(id: any, data: any, token: any): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });

    return this._http.put(this.url + 'configuracion/actualizar_politica_precio/' + id, data, { headers: headers });
  }

  // Eliminar política de precio
  eliminar_politica_precio(id: any, token: any): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });

    return this._http.delete(this.url + 'configuracion/eliminar_politica_precio/' + id, { headers: headers });
  }

  // ======================== AUDITORÍA ========================

  // Obtener auditoría de configuración
  obtener_auditoria_configuracion(desde: string = '', hasta: string = '', limite: string = '100', token: any): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });
  
    // 🔧 CORREGIR: Construir URL correctamente sin parámetros vacíos
    let endpoint = 'configuracion/obtener_auditoria_configuracion';
    
    // Solo agregar parámetros si no están vacíos
    const params: string[] = [];
    
    if (desde && desde.trim() !== '') {
      params.push(desde);
    } else {
      params.push('_'); // Placeholder para parámetro vacío
    }
    
    if (hasta && hasta.trim() !== '') {
      params.push(hasta);
    } else {
      params.push('_'); // Placeholder para parámetro vacío
    }
    
    if (limite && limite.trim() !== '') {
      params.push(limite);
    } else {
      params.push('100'); // Valor por defecto
    }
    
    endpoint += '/' + params.join('/');
    
    console.log('🌐 URL de auditoría generada:', this.url + endpoint);
    
    return this._http.get(this.url + endpoint, { headers: headers });
  }

  // Obtener estadísticas de auditoría
  obtener_estadisticas_auditoria(periodo: string = 'ultimo_mes', token: any): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });

    return this._http.get(this.url + 'configuracion/obtener_estadisticas_auditoria/' + periodo, { headers: headers });
  }
}