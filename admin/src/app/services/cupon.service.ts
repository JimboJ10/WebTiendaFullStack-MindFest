import { GLOBAL } from './GLOBAL';
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class CuponService {

  private apiUrl = GLOBAL.origin;

  constructor(private _http: HttpClient) { }

  private getAuthHeaders(): HttpHeaders {
    return new HttpHeaders();
  }

  listarCupones(): Observable<any> {
    const headers = this.getAuthHeaders();
    return this._http.get(`${this.apiUrl}/listar_cupones`, { headers });
  }

  buscarCuponPorCodigo(codigo: string): Observable<any> {
    const headers = this.getAuthHeaders();
    return this._http.get(`${this.apiUrl}/cupones/buscar`, { params: { codigo }, headers });
  }

  registrarCupon(data: any): Observable<any> {
    const headers = this.getAuthHeaders();
    return this._http.post(`${this.apiUrl}/registrar_cupones`, data, { headers });
  }

  obtenerCupon(id: string): Observable<any> {
    const headers = this.getAuthHeaders();
    return this._http.get(`${this.apiUrl}/obtener_cupones/${id}`, { headers });
  }

  actualizarCupon(id: string, data: any): Observable<any> {
    const headers = this.getAuthHeaders();
    return this._http.put(`${this.apiUrl}/actualizar_cupones/${id}`, data, { headers });
  }

  eliminarCupon(id: string): Observable<any> {
    const headers = this.getAuthHeaders();
    return this._http.delete(`${this.apiUrl}/eliminar_cupones/${id}`, { headers });
  }
}
