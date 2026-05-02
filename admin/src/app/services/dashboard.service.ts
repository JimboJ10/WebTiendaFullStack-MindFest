import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { GLOBAL } from './GLOBAL';

@Injectable({
  providedIn: 'root'
})
export class DashboardService {

  public url;

  constructor(private _http: HttpClient) {
    this.url = GLOBAL.url;
  }

  // ======================== MÉTRICAS PRINCIPALES ========================

  // Obtener métricas generales del dashboard
  obtener_metricas_generales(token: string): Observable<any> {
    let headers = new HttpHeaders().set('Content-Type', 'application/json')
                                   .set('Authorization', token);

    return this._http.get(`${this.url}metricas_generales`, { headers: headers });
  }

  // Obtener datos para gráfico de ventas
  obtener_datos_grafico_ventas(periodo: string, token: string): Observable<any> {
    let headers = new HttpHeaders().set('Content-Type', 'application/json')
                                   .set('Authorization', token);

    return this._http.get(`${this.url}grafico_ventas/${periodo}`, { headers: headers });
  }

  // Obtener productos más vendidos
  obtener_productos_mas_vendidos(limite: number, token: string): Observable<any> {
    let headers = new HttpHeaders().set('Content-Type', 'application/json')
                                   .set('Authorization', token);

    return this._http.get(`${this.url}productos_mas_vendidos/${limite}`, { headers: headers });
  }

  // Obtener categorías más vendidas
  obtener_categorias_mas_vendidas(token: string): Observable<any> {
    let headers = new HttpHeaders().set('Content-Type', 'application/json')
                                   .set('Authorization', token);

    return this._http.get(`${this.url}categorias_mas_vendidas`, { headers: headers });
  }

  // Obtener actividad reciente
  obtener_actividad_reciente(limite: number, token: string): Observable<any> {
    let headers = new HttpHeaders().set('Content-Type', 'application/json')
                                   .set('Authorization', token);

    return this._http.get(`${this.url}actividad_reciente/${limite}`, { headers: headers });
  }

  verificar_stock_minimo(token: string): Observable<any> {
    let headers = new HttpHeaders().set('Content-Type', 'application/json')
                                   .set('Authorization', token);
  
    return this._http.get(`${this.url}productos/verificar_stock_minimo`, { headers: headers });
  }

  // Obtener productos con stock bajo
  obtener_productos_stock_bajo(token: string): Observable<any> {
    let headers = new HttpHeaders().set('Content-Type', 'application/json')
                                   .set('Authorization', token);

    return this._http.get(`${this.url}productos_stock_bajo`, { headers: headers });
  }

  // Obtener resumen de ventas del día
  obtener_resumen_ventas_hoy(token: string): Observable<any> {
    let headers = new HttpHeaders().set('Content-Type', 'application/json')
                                   .set('Authorization', token);

    return this._http.get(`${this.url}resumen_ventas_hoy`, { headers: headers });
  }
}