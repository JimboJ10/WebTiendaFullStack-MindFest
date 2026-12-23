import { escapeHtml } from '../../../../../../shared/frontend-security';
import { sessionMarker } from '../../../auth.interceptor';
import { Component, OnInit } from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import { PromocionService } from '../../../services/promocion.service';
import Swal from 'sweetalert2';

declare var iziToast: any;

// Interfaces para tipado
interface PromocionDetalle {
  promocionid: number;
  codigo: string;
  nombre: string;
  descripcion: string;
  tipo_descuento: string;
  valor_descuento: number;
  descuento_maximo?: number;
  monto_minimo_compra: number;
  fecha_inicio: string;
  fecha_fin: string;
  limite_usos?: number;
  usos_actuales: number;
  limite_por_usuario: number;
  activo: boolean;
  visible_publico: boolean;
  codigo_automatico: boolean;
  usuarioid_creador: number;
  fecha_creacion: string;
  fecha_actualizacion: string;
  creador: string;
}

interface HistorialUso {
  usoid: number;
  usuarioid: number;
  ventaid: number;
  monto_descuento: number;
  fecha_uso: string;
  cliente_nombres: string;
  cliente_apellidos: string;
  cliente_email: string;
  nventa: string;
  subtotal_venta: number;
}

interface Estadisticas {
  total_usos: number;
  usuarios_unicos: number;
  monto_total_descuento: number;
  monto_promedio_descuento: number;
  ultimo_uso: string;
  primer_uso: string;
  ventas_generadas: number;
  ingresos_totales: number;
}

@Component({
  standalone: false,
  selector: 'app-show-promocion',
  templateUrl: './show-promocion.component.html',
  styleUrls: ['./show-promocion.component.css']
})
export class ShowPromocionComponent implements OnInit {

  public token = sessionMarker() || '';
  public id = '';
  
  // Datos principales
  public promocion: PromocionDetalle | null = null;
  public historial_usos: HistorialUso[] = [];
  public estadisticas: Estadisticas | null = null;
  
  // Datos de restricciones
  public categorias_restringidas: any[] = [];
  public productos_restringidos: any[] = [];
  public usuarios_autorizados: any[] = [];
  
  // Estados
  public load_data = true;
  public load_historial = false;
  public promocion_found = false;
  
  // Filtros para historial
  public filtros_historial = {
    desde: '',
    hasta: '',
    cliente: '',
    orden_campo: 'fecha_uso',
    orden_direccion: 'desc'
  };
  
  // Paginación del historial
  public pagina_actual = 1;
  public registros_por_pagina = 10;
  public historial_filtrado: HistorialUso[] = [];
  
  // Configuración de fechas
  public fecha_minima = '';
  public fecha_maxima = '';

  public Math = Math;

  constructor(
    private _router: Router,
    private _route: ActivatedRoute,
    private _promocionService: PromocionService
  ) {
    this.configurar_fechas();
  }

  ngOnInit(): void {
    this._route.params.subscribe(params => {
      this.id = params['id'];
      this.cargar_promocion();
    });
  }

  configurar_fechas(): void {
    const hoy = new Date();
    this.fecha_maxima = hoy.toISOString().split('T')[0];
    
    const fechaMinima = new Date();
    fechaMinima.setFullYear(fechaMinima.getFullYear() - 2);
    this.fecha_minima = fechaMinima.toISOString().split('T')[0];
  }

  cargar_promocion(): void {
    this.load_data = true;
    
    this._promocionService.obtener_promocion(this.id).subscribe(
      response => {
        if (response.promocion) {
          this.promocion = response.promocion;
          this.categorias_restringidas = response.categorias || [];
          this.productos_restringidos = response.productos || [];
          this.usuarios_autorizados = response.usuarios || [];
          this.estadisticas = response.estadisticas || this.inicializar_estadisticas();
          
          this.promocion_found = true;
          this.cargar_historial_usos();
        } else {
          this.promocion_found = false;
          iziToast.error({
            title: 'Error',
            message: 'Promoción no encontrada',
            position: 'topRight'
          });
        }
        this.load_data = false;
      },
      error => {
        console.error('Error al cargar promoción:');
        this.load_data = false;
        this.promocion_found = false;
        iziToast.error({
          title: 'Error',
          message: 'Error al cargar la promoción',
          position: 'topRight'
        });
      }
    );
  }

  cargar_historial_usos(): void {
    this.load_historial = true;
    
    this._promocionService.obtener_historial_usos(this.id).subscribe(
      response => {
        this.historial_usos = response || [];
        this.aplicar_filtros_historial();
        this.load_historial = false;
      },
      error => {
        console.error('Error al cargar historial:');
        this.load_historial = false;
        iziToast.warning({
          title: 'Advertencia',
          message: 'No se pudo cargar el historial de usos',
          position: 'topRight'
        });
      }
    );
  }

  inicializar_estadisticas(): Estadisticas {
    return {
      total_usos: 0,
      usuarios_unicos: 0,
      monto_total_descuento: 0,
      monto_promedio_descuento: 0,
      ultimo_uso: '',
      primer_uso: '',
      ventas_generadas: 0,
      ingresos_totales: 0
    };
  }

  // ======================== GESTIÓN DEL HISTORIAL ========================

  aplicar_filtros_historial(): void {
    let historial_temp = [...this.historial_usos];
    
    // Filtro por fechas
    if (this.filtros_historial.desde) {
      const fechaDesde = new Date(this.filtros_historial.desde);
      historial_temp = historial_temp.filter(uso => 
        new Date(uso.fecha_uso) >= fechaDesde
      );
    }
    
    if (this.filtros_historial.hasta) {
      const fechaHasta = new Date(this.filtros_historial.hasta + 'T23:59:59');
      historial_temp = historial_temp.filter(uso => 
        new Date(uso.fecha_uso) <= fechaHasta
      );
    }
    
    // Filtro por cliente
    if (this.filtros_historial.cliente.trim()) {
      const busqueda = this.filtros_historial.cliente.toLowerCase();
      historial_temp = historial_temp.filter(uso => 
        `${uso.cliente_nombres} ${uso.cliente_apellidos}`.toLowerCase().includes(busqueda) ||
        uso.cliente_email.toLowerCase().includes(busqueda) ||
        uso.nventa.toLowerCase().includes(busqueda)
      );
    }
    
    // Ordenamiento
    historial_temp.sort((a, b) => {
      let valorA: any, valorB: any;
      
      switch (this.filtros_historial.orden_campo) {
        case 'fecha_uso':
          valorA = new Date(a.fecha_uso);
          valorB = new Date(b.fecha_uso);
          break;
        case 'cliente':
          valorA = `${a.cliente_nombres} ${a.cliente_apellidos}`;
          valorB = `${b.cliente_nombres} ${b.cliente_apellidos}`;
          break;
        case 'monto_descuento':
          valorA = a.monto_descuento;
          valorB = b.monto_descuento;
          break;
        case 'subtotal_venta':
          valorA = a.subtotal_venta;
          valorB = b.subtotal_venta;
          break;
        default:
          valorA = new Date(a.fecha_uso);
          valorB = new Date(b.fecha_uso);
      }
      
      if (this.filtros_historial.orden_direccion === 'asc') {
        return valorA > valorB ? 1 : -1;
      } else {
        return valorA < valorB ? 1 : -1;
      }
    });
    
    this.historial_filtrado = historial_temp;
    this.pagina_actual = 1;
  }

  cambiar_orden_historial(campo: string): void {
    if (this.filtros_historial.orden_campo === campo) {
      this.filtros_historial.orden_direccion = 
        this.filtros_historial.orden_direccion === 'asc' ? 'desc' : 'asc';
    } else {
      this.filtros_historial.orden_campo = campo;
      this.filtros_historial.orden_direccion = 'desc';
    }
    this.aplicar_filtros_historial();
  }

  obtener_historial_paginado() {
    const inicio = (this.pagina_actual - 1) * this.registros_por_pagina;
    const fin = inicio + this.registros_por_pagina;
    return this.historial_filtrado.slice(inicio, fin);
  }

  get total_paginas_historial() {
    return Math.ceil(this.historial_filtrado.length / this.registros_por_pagina);
  }

  cambiar_pagina_historial(pagina: number): void {
    if (pagina >= 1 && pagina <= this.total_paginas_historial) {
      this.pagina_actual = pagina;
    }
  }

  limpiar_filtros_historial(): void {
    this.filtros_historial = {
      desde: '',
      hasta: '',
      cliente: '',
      orden_campo: 'fecha_uso',
      orden_direccion: 'desc'
    };
    this.aplicar_filtros_historial();
  }

  // ======================== ACCIONES DE PROMOCIÓN ========================

  cambiar_estado_promocion(): void {
    if (!this.promocion) return;
    
    const nuevoEstado = !this.promocion.activo;
    const mensaje = nuevoEstado ? 'activar' : 'desactivar';
    
    Swal.fire({
      title: '¿Confirmar cambio?',
      text: `¿Deseas ${mensaje} esta promoción?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#6c757d',
      confirmButtonText: `Sí, ${mensaje}`,
      cancelButtonText: 'Cancelar'
    }).then((result) => {
      if (result.isConfirmed && this.promocion) {
        const datosActualizacion = {
          ...this.promocion,
          activo: nuevoEstado
        };
        
        this._promocionService.actualizar_promocion(this.id, datosActualizacion).subscribe(
          response => {
            if (this.promocion) {
              this.promocion.activo = nuevoEstado;
            }
            Swal.fire(
              '¡Actualizado!', 
              `Promoción ${nuevoEstado ? 'activada' : 'desactivada'} con éxito`, 
              'success'
            );
          },
          error => {
            console.error('Error al cambiar estado:');
            Swal.fire('Error', 'Error al cambiar el estado de la promoción', 'error');
          }
        );
      }
    });
  }

  eliminar_promocion(): void {
    if (!this.promocion) return;
    
    if (this.estadisticas && this.estadisticas.total_usos > 0) {
      Swal.fire({
        title: '⚠️ Promoción con usos registrados',
        html: `
          <div class="text-left">
            <p><strong>Esta promoción tiene ${escapeHtml(this.estadisticas.total_usos)} usos registrados.</strong></p>
            <p>Eliminarla podría afectar la integridad de los datos históricos.</p>
            <p>¿Estás seguro de continuar?</p>
          </div>
        `,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#d33',
        cancelButtonColor: '#6c757d',
        confirmButtonText: 'Sí, eliminar de todas formas',
        cancelButtonText: 'Cancelar'
      }).then((result) => {
        if (result.isConfirmed) {
          this.procesar_eliminacion();
        }
      });
    } else {
      Swal.fire({
        title: '¿Estás seguro?',
        text: `¿Deseas eliminar la promoción "${this.promocion.nombre}"?`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#d33',
        cancelButtonColor: '#3085d6',
        confirmButtonText: 'Sí, eliminar',
        cancelButtonText: 'Cancelar'
      }).then((result) => {
        if (result.isConfirmed) {
          this.procesar_eliminacion();
        }
      });
    }
  }

  procesar_eliminacion(): void {
    this._promocionService.eliminar_promocion(this.id).subscribe(
      response => {
        Swal.fire({ title: '¡Eliminado!', text: response.message, icon: 'success' }).then(() => {
          this._router.navigate(['/panel/promociones']);
        });
      },
      error => {
        console.error('Error al eliminar:');
        Swal.fire({ title: 'Error', text: error.error?.error || 'Error al eliminar la promoción', icon: 'error' });
      }
    );
  }

  // ======================== MÉTODOS AUXILIARES ========================

  obtener_estado_promocion(): string {
    if (!this.promocion) return 'Desconocido';
    
    if (!this.promocion.activo) return 'Inactiva';
    
    const hoy = new Date();
    const fechaInicio = new Date(this.promocion.fecha_inicio);
    const fechaFin = new Date(this.promocion.fecha_fin);
    
    if (hoy < fechaInicio) return 'Programada';
    if (hoy > fechaFin) return 'Expirada';
    if (this.promocion.limite_usos && this.promocion.usos_actuales >= this.promocion.limite_usos) return 'Agotada';
    
    return 'Activa';
  }

  obtener_color_estado(): string {
    const estado = this.obtener_estado_promocion();
    switch (estado) {
      case 'Activa': return 'success';
      case 'Programada': return 'info';
      case 'Expirada': return 'secondary';
      case 'Agotada': return 'warning';
      case 'Inactiva': return 'danger';
      default: return 'secondary';
    }
  }

  getTipoDescuentoText(tipo: string): string {
    switch (tipo) {
      case 'porcentaje': return 'Porcentaje';
      case 'monto_fijo': return 'Monto Fijo';
      case 'envio_gratis': return 'Envío Gratis';
      default: return tipo;
    }
  }

  formatearValorDescuento(): string {
    if (!this.promocion) return '';
    
    switch (this.promocion.tipo_descuento) {
      case 'porcentaje':
        return `${this.promocion.valor_descuento}%`;
      case 'monto_fijo':
        return `$${this.promocion.valor_descuento}`;
      case 'envio_gratis':
        return 'Envío Gratis';
      default:
        return this.promocion.valor_descuento.toString();
    }
  }

  calcular_progreso_usos(): number {
    if (!this.promocion || !this.promocion.limite_usos) return 100;
    return (this.promocion.usos_actuales / this.promocion.limite_usos) * 100;
  }

  obtener_dias_restantes(): number {
    if (!this.promocion) return 0;
    
    const hoy = new Date();
    const fechaFin = new Date(this.promocion.fecha_fin);
    const diferencia = fechaFin.getTime() - hoy.getTime();
    
    return Math.ceil(diferencia / (1000 * 3600 * 24));
  }

  formatear_fecha(fecha: string): string {
    if (!fecha) return 'N/A';
    return new Date(fecha).toLocaleDateString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  }

  formatear_fecha_simple(fecha: string): string {
    if (!fecha) return 'N/A';
    return new Date(fecha).toLocaleDateString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit'
    });
  }

  formatear_fecha_hora(fecha: string): string {
    if (!fecha) return 'N/A';
    return new Date(fecha).toLocaleString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  obtener_icono_orden_historial(campo: string): string {
    if (this.filtros_historial.orden_campo !== campo) return 'fa-sort';
    return this.filtros_historial.orden_direccion === 'asc' ? 'fa-sort-up' : 'fa-sort-down';
  }

  volver(): void {
    this._router.navigate(['/panel/promociones']);
  }

  editar(): void {
    this._router.navigate(['/panel/promociones/editar', this.id]);
  }

  ver_venta(ventaid: number): void {
    this._router.navigate(['/panel/ventas', ventaid]);
  }
}