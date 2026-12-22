import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, BehaviorSubject, timer } from 'rxjs';
import { GLOBAL } from './GLOBAL';

declare var iziToast: any;

@Injectable({
  providedIn: 'root'
})
export class AlertasService {
  public url;
  
  // BehaviorSubject para manejar alertas en tiempo real
  private alertasSubject = new BehaviorSubject<any[]>([]);
  public alertas$ = this.alertasSubject.asObservable();
  
  private alertasActivas: any[] = [];
  private ultimaVerificacion: Date = new Date();
  
  constructor(private _http: HttpClient) {
    this.url = GLOBAL.url;
  }

  // Verificar stock mínimo
  verificar_stock_minimo(token: any): Observable<any> {
    let headers = new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });

    return this._http.get(this.url + 'productos/verificar_stock_minimo', { headers: headers });
  }

  // Iniciar monitoreo automático de stock
  iniciar_monitoreo_stock(token: any, intervalo: number = 60000): void {
    console.log('🔄 Iniciando monitoreo de stock cada', intervalo / 1000, 'segundos');
    
    // Verificación inmediata
    this.verificar_y_notificar_stock(token);
    
    // Verificación periódica
    timer(0, intervalo).subscribe(() => {
      this.verificar_y_notificar_stock(token);
    });
  }

  // Verificar y notificar stock bajo
  private verificar_y_notificar_stock(token: any): void {
    this.verificar_stock_minimo(token).subscribe(
      response => {
        if (response && response.productos_stock_bajo && response.productos_stock_bajo.length > 0) {
          this.procesar_alertas_stock(response.productos_stock_bajo);
        } else {
          // No hay alertas, limpiar alertas existentes
          this.limpiar_alertas_stock();
        }
      },
      error => {
        console.error('❌ Error al verificar stock:', error);
      }
    );
  }

  // Procesar alertas de stock
  private procesar_alertas_stock(productos: any[]): void {
    const nuevasAlertas: any[] = [];
    
    productos.forEach(producto => {
      const alertaExistente = this.alertasActivas.find(a => 
        a.tipo === 'stock_bajo' && a.producto_id === producto.productoid
      );
      
      if (!alertaExistente) {
        const nuevaAlerta = {
          id: `stock_${producto.productoid}_${Date.now()}`,
          tipo: 'stock_bajo',
          producto_id: producto.productoid,
          titulo: '⚠️ Stock Bajo',
          mensaje: `${producto.titulo} - Stock: ${producto.stock} (Mín: ${producto.stock_minimo || 5})`,
          fecha: new Date(),
          leida: false,
          producto: producto
        };
        
        nuevasAlertas.push(nuevaAlerta);
        this.alertasActivas.push(nuevaAlerta);
        
        // En pantallas pequeñas se consultan desde el botón de alertas.
        if (window.matchMedia('(min-width: 992px) and (min-height: 600px)').matches) {
          this.mostrar_notificacion_stock(producto);
        }
      }
    });
    
    if (nuevasAlertas.length > 0) {
      this.alertasSubject.next([...this.alertasActivas]);
      console.log('🚨 Nuevas alertas de stock:', nuevasAlertas.length);
    }
  }

  // Mostrar notificación toast
  private mostrar_notificacion_stock(producto: any): void {
    iziToast.warning({
      title: '⚠️ Stock Bajo',
      message: `${producto.titulo} - Solo quedan ${producto.stock} unidades`,
      position: 'topRight',
      timeout: 8000,
      closeOnClick: true,
      progressBar: true,
      buttons: [
        ['<button>Ver Producto</button>', (instance: any, toast: any) => {
          window.open(`/panel/productos/inventario/${producto.productoid}`, '_blank');
          instance.hide({ transitionOut: 'fadeOut' }, toast);
        }],
        ['<button>Cerrar</button>', (instance: any, toast: any) => {
          instance.hide({ transitionOut: 'fadeOut' }, toast);
        }]
      ]
    });
  }

  // Limpiar alertas de stock
  private limpiar_alertas_stock(): void {
    const alertasStock = this.alertasActivas.filter(a => a.tipo === 'stock_bajo');
    if (alertasStock.length > 0) {
      this.alertasActivas = this.alertasActivas.filter(a => a.tipo !== 'stock_bajo');
      this.alertasSubject.next([...this.alertasActivas]);
      console.log('✅ Alertas de stock limpiadas');
    }
  }

  // Marcar alerta como leída
  marcar_alerta_leida(alertaId: string): void {
    const alerta = this.alertasActivas.find(a => a.id === alertaId);
    if (alerta) {
      alerta.leida = true;
      this.alertasSubject.next([...this.alertasActivas]);
    }
  }

  // Obtener alertas activas
  obtener_alertas_activas(): any[] {
    return this.alertasActivas.filter(a => !a.leida);
  }

  // Obtener conteo de alertas no leídas
  obtener_conteo_no_leidas(): number {
    return this.alertasActivas.filter(a => !a.leida).length;
  }

  // ✅ AGREGAR: Método público para procesar alertas desde el dashboard
  procesar_alertas_stock_desde_dashboard(productos: any[]): void {
    console.log('🔄 Procesando alertas desde dashboard:', productos.length);
    this.procesar_alertas_stock(productos);
  }
  
  // ✅ AGREGAR: Método para verificar si hay alertas pendientes
  hay_alertas_stock_pendientes(): boolean {
    return this.alertasActivas.filter(a => a.tipo === 'stock_bajo' && !a.leida).length > 0;
  }
  
  // ✅ AGREGAR: Obtener productos con stock bajo sin procesar alertas
  obtener_productos_stock_bajo_silencioso(): any[] {
    return this.alertasActivas
      .filter(a => a.tipo === 'stock_bajo')
      .map(a => a.producto);
  }
  
  // ✅ MEJORAR: Verificar y notificar stock bajo con callback para dashboard
  verificar_y_notificar_stock_con_callback(token: any, callback?: (productos: any[]) => void): void {
    this.verificar_stock_minimo(token).subscribe(
      response => {
        if (response && response.productos_stock_bajo && response.productos_stock_bajo.length > 0) {
          this.procesar_alertas_stock(response.productos_stock_bajo);
          
          // 🔥 CALLBACK para actualizar dashboard
          if (callback) {
            callback(response.productos_stock_bajo);
          }
        } else {
          this.limpiar_alertas_stock();
          
          if (callback) {
            callback([]);
          }
        }
      },
      error => {
        console.error('❌ Error al verificar stock:', error);
        if (callback) {
          callback([]);
        }
      }
    );
  }
}