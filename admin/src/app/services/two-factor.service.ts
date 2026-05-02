import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { GLOBAL } from './GLOBAL';

@Injectable({
  providedIn: 'root'
})
export class TwoFactorService {
  
  public url: string;

  constructor(private _http: HttpClient) {
    this.url = GLOBAL.url;
  }

  // Configurar 2FA - Generar QR y secret
  configurar_2fa(email: string, token: string): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });

    return this._http.post(`${this.url}2fa/configurar`, { email }, { headers });
  }

  // Verificar código 2FA
  verificar_2fa(token_code: string, secret: string): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json'
    });

    return this._http.post(`${this.url}2fa/verificar`, { 
      token: token_code, 
      secret 
    }, { headers });
  }

  // Cambiar estado de 2FA (activar/desactivar)
  cambiar_estado_2fa(email: string, enabled: boolean, token: string): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });

    return this._http.post(`${this.url}2fa/cambiar-estado`, { 
      email, 
      enabled 
    }, { headers });
  }

  // Obtener estado actual de 2FA
  obtener_estado_2fa(email: string, token: string): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });

    return this._http.get(`${this.url}2fa/estado/${email}`, { headers });
  }
}