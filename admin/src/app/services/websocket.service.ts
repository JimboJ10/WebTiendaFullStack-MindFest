import { GLOBAL } from './GLOBAL';
import { Injectable } from '@angular/core';
import { io, Socket } from 'socket.io-client';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class WebSocketService {
  private socket: Socket;

  constructor() {
    this.socket = io(GLOBAL.origin, { withCredentials: true });
  }

  // Escuchar nuevas ventas
  onNuevaVenta(): Observable<any> {
    return new Observable(observer => {
      this.socket.on('nueva-venta', (data: any) => {
        observer.next(data);
      });
    });
  }

  // Escuchar actualizaciones de ventas
  onActualizacionVenta(): Observable<any> {
    return new Observable(observer => {
      this.socket.on('venta-actualizada', (data: any) => {
        observer.next(data);
      });
    });
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
    }
  }
}