import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { GLOBAL } from './GLOBAL';

@Injectable({
  providedIn: 'root'
})
export class ProductoService {

  public url: string;

  constructor(private _http: HttpClient) {
    this.url = GLOBAL.url;
  }

  registrarProducto(producto: any, file: File, token: string): Observable<any> {
    const headers = new HttpHeaders({
      'Authorization': token
    });
    
    const formData = new FormData();
    formData.append('titulo', producto.titulo);
    formData.append('precio', producto.precio);
    formData.append('stock', producto.stock);
    formData.append('categoria', producto.categoria);
    formData.append('proveedor', producto.proveedor); // 🆕 Agregar proveedor
    formData.append('descripcion', producto.descripcion);
    formData.append('contenido', producto.contenido);
    formData.append('portada', file);
  
    return this._http.post(`${this.url}registrar_producto`, formData, { headers });
  }

  listarProductos(token?: string): Observable<any> {
    let headers: HttpHeaders;
    
    if (token) {
      headers = new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': token
      });
    } else {
      const storedToken = localStorage.getItem('token');
      headers = new HttpHeaders({
        'Content-Type': 'application/json',
        'Authorization': storedToken || ''
      });
    }
    
    return this._http.get(`${this.url}listar_productos`, { headers });
  }

  obtenerCategorias(token?: string): Observable<any> {
    const storedToken = token || localStorage.getItem('token');
    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': storedToken || ''
    });
    
    return this._http.get(`${this.url}categorias`, { headers });
  }

  obtenerProducto(id: string, token?: string): Observable<any> {
    const storedToken = token || localStorage.getItem('token');
    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': storedToken || ''
    });
    
    return this._http.get(`${this.url}obtener_producto/${id}`, { headers });
  }

  actualizarProducto(id: string, producto: any, file: File | undefined, token?: string): Observable<any> {
    const storedToken = token || localStorage.getItem('token');
    const headers = new HttpHeaders({
      'Authorization': storedToken || ''
    });
    
    const formData = new FormData();
    formData.append('titulo', producto.titulo);
    formData.append('precio', producto.precio);
    formData.append('stock', producto.stock);
    formData.append('categoria', producto.categoria);
    formData.append('descripcion', producto.descripcion);
    formData.append('contenido', producto.contenido);
    
    if (file) {
      formData.append('portada', file);
    }

    return this._http.put(`${this.url}actuaizar_producto/${id}`, formData, { headers });
  }

  eliminarProducto(id: string, token?: string): Observable<any> {
    const storedToken = token || localStorage.getItem('token');
    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': storedToken || ''
    });
    
    return this._http.delete(`${this.url}eliminar_producto/${id}`, { headers });
  }

  listarInventarioProducto(id: string, token?: string): Observable<any> {
    const storedToken = token || localStorage.getItem('token');
    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': storedToken || ''
    });
    
    return this._http.get(`${this.url}listar_inventario_producto/${id}`, { headers });
  }

  eliminarInventarioProducto(id: string, token?: string): Observable<any> {
    const storedToken = token || localStorage.getItem('token');
    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': storedToken || ''
    });
    
    return this._http.delete(`${this.url}eliminar_inventario_producto/${id}`, { headers });
  }

  registrarInventarioProducto(inventario: any, token?: string): Observable<any> {
    const storedToken = token || localStorage.getItem('token');
    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': storedToken || ''
    });
    
    return this._http.post(`${this.url}registrar_inventario_producto`, inventario, { headers });
  }

  ObtenerReviewProductoPublico(productoid: any, token?: string): Observable<any> {
    const storedToken = token || localStorage.getItem('token');
    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': storedToken || ''
    });
    
    return this._http.get(`${this.url}obtener_review_producto_publico/${productoid}`, { headers });
  }

  obtenerProveedoresActivos(token?: string): Observable<any> {
    const storedToken = token || localStorage.getItem('token');
    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': storedToken || ''
    });
    
    return this._http.get(`${this.url}proveedores_activos`, { headers });
  }

}