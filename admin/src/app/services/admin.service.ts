import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class AdminService {
  private apiUrl = 'http://localhost:3000';
  private token: string | null = null;

  constructor(private http: HttpClient) {}

  setToken(token: string): void {
    this.token = token;
    localStorage.setItem('authToken', token);
  }

  // Obtener token almacenado
  getToken(): string | null {
    if (!this.token) {
      this.token = localStorage.getItem('authToken');
    }
    return this.token;
  }
  
  private getAuthHeaders(): HttpHeaders {
    const token = this.getToken();
    return new HttpHeaders({
      Authorization: `Bearer ${token}`,
    });
  }

  login(data: any): Observable<any> {
    // Si incluye código 2FA, enviarlo en el body
    const loginData = {
      email: data.email,
      password: data.password,
      ...(data.twoFactorCode && { twoFactorCode: data.twoFactorCode })
    };

    return this.http.post(`${this.apiUrl}/login`, loginData);
  }

  getKpiGananciasMensuales(year?: number): Observable<any> {
    const headers = this.getAuthHeaders();
    const params = new HttpParams().set('year', year || new Date().getFullYear());
    return this.http.get(`${this.apiUrl}/kpi-ganancias-mensuales`, { headers, params });
  }

  obtenerVentas(desde: any | null, hasta: any | null): Observable<any> {
    const headers = this.getAuthHeaders();
    const params = new HttpParams()
        .set('desde', desde || '')
        .set('hasta', hasta || '');
    return this.http.get(`${this.apiUrl}/obtener_ventas/${desde}/${hasta}`, { headers });
  }

  obtenerDetallesVenta(ventaid: string): Observable<any> {
    const headers = this.getAuthHeaders();
    return this.http.get(`${this.apiUrl}/obtener_detalles_cliente/${ventaid}`, { headers });
  }

  obtenerEstadosVenta(): Observable<any> {
    const headers = this.getAuthHeaders();
    return this.http.get(`${this.apiUrl}/estados-venta`, { headers });
  }

  actualizarEstadoVenta(ventaid: string, datos: any): Observable<any> {
    const headers = this.getAuthHeaders();
    return this.http.put(`${this.apiUrl}/venta-estado/${ventaid}`, datos, { headers });
  }

  enviarCorreoCompra(ventaid: string): Observable<any> {
    const headers = this.getAuthHeaders();
    return this.http.post(`${this.apiUrl}/enviar_correo_compra/${ventaid}`, {}, { headers });
  }


  // ✅ RUTA ACTUALIZADA - Cambiar contraseña para cualquier usuario autenticado
  cambiarPassword(datos: { currentPassword: string, newPassword: string }): Observable<any> {
    const headers = this.getAuthHeaders();
    return this.http.post(`${this.apiUrl}/cambiar-password-1`, datos, { headers });
  }

  // ✅ RUTA ACTUALIZADA - Solicitar restablecimiento de contraseña
  solicitarRestablecimiento(email: string): Observable<any> {
    // Esta no requiere autenticación
    return this.http.post(`${this.apiUrl}/solicitar-restablecimiento-1`, { email });
  }

  // ✅ RUTA ACTUALIZADA - Restablecer contraseña con token
  restablecerPassword(token: string, newPassword: string): Observable<any> {
    // Esta no requiere autenticación
    return this.http.post(`${this.apiUrl}/restablecer-password-1`, { 
      token, 
      newPassword 
    });
  }

  // Validar fortaleza de contraseña
  validarPasswordSegura(password: string): { valid: boolean, errors: string[] } {
    const errors: string[] = [];
    
    if (password.length < 8) {
      errors.push('Debe tener al menos 8 caracteres');
    }
    
    if (!/[a-z]/.test(password)) {
      errors.push('Debe incluir al menos una letra minúscula');
    }
    
    if (!/[A-Z]/.test(password)) {
      errors.push('Debe incluir al menos una letra mayúscula');
    }
    
    if (!/\d/.test(password)) {
      errors.push('Debe incluir al menos un número');
    }
    
    if (!/[@$!%*?&]/.test(password)) {
      errors.push('Debe incluir al menos un símbolo especial (@$!%*?&)');
    }
    
    return {
      valid: errors.length === 0,
      errors
    };
  }

}

