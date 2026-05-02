import { Component, OnInit, OnDestroy, EventEmitter, Output } from '@angular/core';
import { AlertasService } from '../../../services/alertas.service';
import { Router, NavigationEnd } from '@angular/router';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';

declare var $: any;

@Component({
  selector: 'app-alertas-flotantes',
  templateUrl: './alertas-flotantes.component.html',
  styleUrls: ['./alertas-flotantes.component.css']
})
export class AlertasFlotantesComponent implements OnInit, OnDestroy {

  @Output() alertasActualizadas = new EventEmitter<any[]>();
  
  public alertas: any[] = [];
  public mostrar_panel: boolean = false;
  public conteo_no_leidas: number = 0;
  public mostrar_alertas: boolean = false; // ✅ NUEVO: Controlar visibilidad
  
  private alertasSubscription!: Subscription;
  private routerSubscription!: Subscription;
  private token = localStorage.getItem('token');

  constructor(
    private _alertasService: AlertasService,
    private router: Router // ✅ AGREGAR: Router para detectar cambios de ruta
  ) { }

  ngOnInit(): void {
    this.verificar_autenticacion();
    this.escuchar_cambios_ruta();
    
    // Solo inicializar alertas si está autenticado
    if (this.mostrar_alertas) {
      this.inicializar_alertas();
    }
  }

  ngOnDestroy(): void {
    if (this.alertasSubscription) {
      this.alertasSubscription.unsubscribe();
    }
    if (this.routerSubscription) {
      this.routerSubscription.unsubscribe();
    }
  }

  // ✅ NUEVO: Verificar si el usuario está autenticado
  verificar_autenticacion(): void {
    const token = localStorage.getItem('token');
    const rutaActual = this.router.url;
    
    // Ocultar alertas en rutas públicas
    const rutasPublicas = ['/login', '/verificacion-2fa'];
    const esRutaPublica = rutasPublicas.some(ruta => rutaActual.includes(ruta));
    
    this.mostrar_alertas = !!(token && !esRutaPublica);
    
    console.log('🔍 Verificación alertas:', {
      token: !!token,
      rutaActual,
      esRutaPublica,
      mostrar_alertas: this.mostrar_alertas
    });
  }

  // ✅ NUEVO: Escuchar cambios de ruta
  escuchar_cambios_ruta(): void {
    this.routerSubscription = this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd)
      )
      .subscribe((event: NavigationEnd) => {
        console.log('🔄 Cambio de ruta detectado:', event.url);
        
        // Re-verificar autenticación en cada cambio de ruta
        this.verificar_autenticacion();
        
        // Si pasamos a una ruta pública, limpiar alertas
        if (!this.mostrar_alertas) {
          this.mostrar_panel = false;
          this.alertas = [];
          this.conteo_no_leidas = 0;
          
          // Cancelar suscripción si existe
          if (this.alertasSubscription) {
            this.alertasSubscription.unsubscribe();
          }
        }
        // Si pasamos a una ruta privada y no tenemos alertas iniciadas
        else if (this.mostrar_alertas && !this.alertasSubscription) {
          this.token = localStorage.getItem('token'); // Actualizar token
          this.inicializar_alertas();
        }
      });
  }

  inicializar_alertas(): void {
    // Solo inicializar si está autenticado
    if (!this.mostrar_alertas || !this.token) {
      return;
    }

    // Suscribirse a las alertas
    this.alertasSubscription = this._alertasService.alertas$.subscribe(
      alertas => {
        this.alertas = alertas;
        this.conteo_no_leidas = alertas.filter(a => !a.leida).length;
        console.log('📊 Alertas actualizadas:', this.alertas.length, 'no leídas:', this.conteo_no_leidas);
        
        // ✅ EMITIR: Notificar cambios al dashboard
        const productosStockBajo = alertas
          .filter(a => a.tipo === 'stock_bajo')
          .map(a => a.producto);
        this.alertasActualizadas.emit(productosStockBajo);
      }
    );

    // Iniciar monitoreo de stock (cada 2 minutos)
    this._alertasService.iniciar_monitoreo_stock(this.token, 120000);
  }

  forzar_verificacion_stock(): void {
    if (this.token && this.mostrar_alertas) {
      console.log('🔄 Forzando verificación de stock...');
      this._alertasService.verificar_y_notificar_stock_con_callback(
        this.token,
        (productos) => {
          console.log(`✅ Verificación forzada completada: ${productos.length} productos`);
          this.alertasActualizadas.emit(productos);
        }
      );
    }
  }

  toggle_panel(): void {
    // Solo permitir toggle si está autenticado
    if (this.mostrar_alertas) {
      this.mostrar_panel = !this.mostrar_panel;
    }
  }

  marcar_leida(alerta: any): void {
    if (this.mostrar_alertas) {
      this._alertasService.marcar_alerta_leida(alerta.id);
    }
  }

  ir_a_producto(alerta: any): void {
    if (this.mostrar_alertas && alerta.tipo === 'stock_bajo' && alerta.producto) {
      window.location.href = `/panel/productos/inventario/${alerta.producto.productoid}`;
      this.marcar_leida(alerta);
      this.mostrar_panel = false;
    }
  }

  cerrar_panel(): void {
    this.mostrar_panel = false;
  }

  obtener_icono_alerta(tipo: string): string {
    switch (tipo) {
      case 'stock_bajo': return 'fas fa-exclamation-triangle text-warning';
      case 'venta_nueva': return 'fas fa-shopping-cart text-success';
      case 'sistema': return 'fas fa-cog text-info';
      default: return 'fas fa-bell text-primary';
    }
  }

  obtener_color_badge(tipo: string): string {
    switch (tipo) {
      case 'stock_bajo': return 'badge-warning';
      case 'venta_nueva': return 'badge-success';
      case 'sistema': return 'badge-info';
      default: return 'badge-primary';
    }
  }
}