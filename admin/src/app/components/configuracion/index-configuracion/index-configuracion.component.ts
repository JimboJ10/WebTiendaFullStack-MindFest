import { sessionMarker } from '../../../auth.interceptor';
import { Component, OnInit } from '@angular/core';
import { ConfiguracionService } from '../../../services/configuracion.service';

declare var iziToast: any;
declare var $: any;

@Component({
  standalone: false,
  selector: 'app-index-configuracion',
  templateUrl: './index-configuracion.component.html',
  styleUrls: ['./index-configuracion.component.css']
})
export class IndexConfiguracionComponent implements OnInit {

  // Variables principales
  public token: string | null;
  public load_data = true;
  public configuraciones: any = {};
  public categorias: any[] = [];
  public categoria_seleccionada = 'todas';
  public configuraciones_modificadas: any[] = [];
  public validando = false;
  public guardando = false;

  // Variables para búsqueda y filtros
  public filtro_busqueda = '';
  public mostrar_solo_requeridas = false;
  public mostrar_solo_modificadas = false;

  // Variables para auditoría
  public mostrar_auditoria = false;
  public auditoria: any[] = [];
  public load_auditoria = false;

  public categorias_procesadas: any[] = [];

  constructor(
    private _configuracionService: ConfiguracionService
  ) {
    this.token = sessionMarker();
  }

  ngOnInit(): void {
    if (this.token) {
      this.cargar_categorias();
      this.cargar_configuraciones();
    }
  }

  // ======================== CARGA DE DATOS ========================

  cargar_categorias(): void {
    this._configuracionService.obtener_categorias_configuracion(this.token).subscribe(
      response => {
        this.categorias = response;
      },
      error => {
        console.error('❌ Error al cargar categorías:');
        this.load_data = false;
        iziToast.error({
          title: 'Error',
          message: 'Error al cargar categorías de configuración',
          position: 'topRight'
        });
      }
    );
  }

  cargar_configuraciones(): void {
    this.load_data = true;
    this._configuracionService.obtener_configuraciones(this.categoria_seleccionada, this.token).subscribe(
      response => {
        this.configuraciones = response;
        this.load_data = false;
        this.procesar_categorias();
      },
      error => {
        console.error('❌ Error al cargar configuraciones:');
        this.load_data = false;
        iziToast.error({
          title: 'Error',
          message: 'Error al cargar configuraciones',
          position: 'topRight'
        });
      }
    );
  }

  procesar_categorias(): void {
    this.categorias_procesadas = Object.keys(this.configuraciones).map(categoria => ({
      nombre: categoria,
      configuraciones: this.obtener_configuraciones_filtradas(categoria)
    })).filter(cat => cat.configuraciones.length > 0);
    
  }

  // ======================== GESTIÓN DE CONFIGURACIONES ========================

  cambiar_categoria(categoria: string): void {
    this.categoria_seleccionada = categoria;
    this.cargar_configuraciones();
    this.configuraciones_modificadas = [];
  }

  aplicar_filtros(): void {
    this.procesar_categorias();
  }

  marcar_como_modificada(configuracion: any): void {
    const index = this.configuraciones_modificadas.findIndex(c => c.clave === configuracion.clave);
    
    if (index === -1) {
      this.configuraciones_modificadas.push({
        clave: configuracion.clave,
        valor: configuracion.valor
      });
    } else {
      this.configuraciones_modificadas[index].valor = configuracion.valor;
    }
  }

  // Manejar cambio de checkbox
  cambiar_valor_boolean(event: any, config: any): void {
    const checkbox = event.target as HTMLInputElement;
    config.valor = checkbox.checked ? 'true' : 'false';
    this.marcar_como_modificada(config);
  }

  validar_configuraciones(): void {
    if (this.configuraciones_modificadas.length === 0) {
      iziToast.warning({
        title: 'Aviso',
        message: 'No hay configuraciones para validar',
        position: 'topRight'
      });
      return;
    }
    this.validando = true;
    
    const data = { 
      configuraciones: this.configuraciones_modificadas.map(config => ({
        clave: config.clave,
        valor: config.valor
      }))
    };

    this._configuracionService.validar_configuraciones(data, this.token).subscribe(
      response => {
        this.validando = false;
        
        if (!response.resultados || !Array.isArray(response.resultados)) {
          iziToast.error({
            title: 'Error',
            message: 'Respuesta de validación inválida',
            position: 'topRight'
          });
          return;
        }
        
        const errores = response.resultados.filter((r: any) => !r.valido);
        const exitosas = response.resultados.filter((r: any) => r.valido);
        
        if (errores.length > 0) {
          let mensaje = `❌ ${errores.length} error(es) encontrado(s):\n\n`;
          errores.forEach((error: any, index: number) => {
            mensaje += `${index + 1}. ${error.clave}: ${error.mensaje}\n`;
          });
          
          iziToast.error({
            title: 'Errores de Validación',
            message: mensaje,
            position: 'topRight',
            timeout: 12000,
            layout: 2,
            balloon: true
          });
        }
        
        if (exitosas.length > 0) {
          iziToast.success({
            title: 'Validación Exitosa',
            message: `✅ ${exitosas.length} configuración(es) válida(s)`,
            position: 'topRight',
            timeout: 4000
          });
        }
        
        
      },
      error => {
        this.validando = false;
        console.error('❌ Error en validación:');
        
        let mensajeError = 'Error al validar configuraciones';
        if (error.error && error.error.detalle) {
          mensajeError += ': ' + error.error.detalle;
        } else if (error.message) {
          mensajeError += ': ' + error.message;
        }
        
        iziToast.error({
          title: 'Error de Conexión',
          message: mensajeError,
          position: 'topRight',
          timeout: 8000
        });
      }
    );
  }

  guardar_configuraciones(): void {
    if (this.configuraciones_modificadas.length === 0) {
      iziToast.warning({
        title: 'Aviso',
        message: 'No hay configuraciones para guardar',
        position: 'topRight'
      });
      return;
    }

    this.guardando = true;
    const data = { configuraciones: this.configuraciones_modificadas };

    this._configuracionService.actualizar_configuraciones(data, this.token).subscribe(
      response => {
        this.guardando = false;
        
        const errores = response.resultados.filter((r: any) => r.estado === 'error');
        const exitosas = response.resultados.filter((r: any) => r.estado === 'success');
        
        if (exitosas.length > 0) {
          iziToast.success({
            title: 'Guardado Exitoso',
            message: `${exitosas.length} configuración(es) guardada(s) correctamente`,
            position: 'topRight'
          });
        }
        
        if (errores.length > 0) {
          let mensaje = 'Errores:\n';
          errores.forEach((error: any) => {
            mensaje += `• ${error.clave}: ${error.mensaje}\n`;
          });
          
          iziToast.error({
            title: 'Errores al Guardar',
            message: mensaje,
            position: 'topRight',
            timeout: 8000
          });
        }
        
        // Recargar configuraciones y limpiar modificadas
        this.cargar_configuraciones();
        this.configuraciones_modificadas = [];
      },
      error => {
        this.guardando = false;
        console.error('Error al guardar:');
        iziToast.error({
          title: 'Error',
          message: 'Error al guardar configuraciones',
          position: 'topRight'
        });
      }
    );
  }

  resetear_configuracion(configuracion: any): void {
    if (confirm(`¿Estás seguro de resetear "${configuracion.nombre}" a su valor por defecto?`)) {
      this._configuracionService.resetear_configuracion(configuracion.clave, this.token).subscribe(
        response => {
          iziToast.success({
            title: 'Reseteado',
            message: `${configuracion.nombre} reseteada a valor por defecto`,
            position: 'topRight'
          });
          
          // Actualizar el valor en la vista
          configuracion.valor = response.valor;
          
          // Remover de modificadas si estaba
          this.configuraciones_modificadas = this.configuraciones_modificadas.filter(
            c => c.clave !== configuracion.clave
          );
          
          // Reprocesar categorías
          this.procesar_categorias();
        },
        error => {
          console.error('Error al resetear:');
          iziToast.error({
            title: 'Error',
            message: 'Error al resetear configuración',
            position: 'topRight'
          });
        }
      );
    }
  }

  // Función para remover cambio individual
  remover_cambio(clave: string): void {
    this.configuraciones_modificadas = this.configuraciones_modificadas.filter(c => c.clave !== clave);
    this.procesar_categorias(); // Reprocesar al remover
  }

  // ======================== UTILIDADES OPTIMIZADAS ========================

  obtener_configuraciones_filtradas(categoria: string): any[] {
    if (!this.configuraciones[categoria]) return [];
    
    let configs = [...this.configuraciones[categoria]];
    
    // Filtro por búsqueda
    if (this.filtro_busqueda.trim()) {
      const busqueda = this.filtro_busqueda.toLowerCase();
      configs = configs.filter(config => 
        config.nombre.toLowerCase().includes(busqueda) ||
        config.descripcion?.toLowerCase().includes(busqueda) ||
        config.clave.toLowerCase().includes(busqueda)
      );
    }
    
    // Filtro solo requeridas
    if (this.mostrar_solo_requeridas) {
      configs = configs.filter(config => config.requerido);
    }
    
    // Filtro solo modificadas
    if (this.mostrar_solo_modificadas) {
      configs = configs.filter(config => 
        this.configuraciones_modificadas.some(m => m.clave === config.clave)
      );
    }
    
    return configs;
  }

  obtener_categorias_con_configuraciones(): any[] {
    return this.categorias_procesadas;
  }

  es_configuracion_modificada(clave: string): boolean {
    return this.configuraciones_modificadas.some(c => c.clave === clave);
  }

  obtener_icono_tipo(tipo: string): string {
    switch (tipo) {
      case 'boolean': return 'fas fa-toggle-on';
      case 'number': return 'fas fa-calculator';
      case 'email': return 'fas fa-envelope';
      case 'url': return 'fas fa-link';
      case 'json': return 'fas fa-code';
      default: return 'fas fa-text-width';
    }
  }

  obtener_color_categoria(categoria: string): string {
    const colores: any = {
      'general': 'primary',
      'ecommerce': 'success',
      'finanzas': 'info',
      'notificaciones': 'warning',
      'seguridad': 'danger'
    };
    return colores[categoria] || 'secondary';
  }

  // Función de exportación
  exportar_configuraciones(formato: string = 'json'): void {
    if (formato === 'json') {
      this._configuracionService.exportar_configuraciones_json(this.categoria_seleccionada, this.token).subscribe(
        response => {
          
          // Crear y descargar archivo JSON
          const blob = new Blob([JSON.stringify(response, null, 2)], {
            type: 'application/json'
          });
          
          const url = window.URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `configuraciones_${new Date().toISOString().split('T')[0]}.json`;
          link.click();
          window.URL.revokeObjectURL(url);
          
          iziToast.success({
            title: 'Exportación Exitosa',
            message: `Configuraciones exportadas en formato JSON`,
            position: 'topRight'
          });
        },
        error => {
          console.error('Error al exportar JSON:');
          iziToast.error({
            title: 'Error',
            message: 'Error al exportar configuraciones',
            position: 'topRight'
          });
        }
      );
    } else if (formato === 'csv') {
      this._configuracionService.exportar_configuraciones_csv(this.categoria_seleccionada, this.token).subscribe(
        response => {
          
          // Crear y descargar archivo CSV
          const blob = new Blob([response], {
            type: 'text/csv'
          });
          
          const url = window.URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `configuraciones_${new Date().toISOString().split('T')[0]}.csv`;
          link.click();
          window.URL.revokeObjectURL(url);
          
          iziToast.success({
            title: 'Exportación Exitosa',
            message: `Configuraciones exportadas en formato CSV`,
            position: 'topRight'
          });
        },
        error => {
          console.error('Error al exportar CSV:');
          iziToast.error({
            title: 'Error',
            message: 'Error al exportar configuraciones',
            position: 'topRight'
          });
        }
      );
    }
  }

  // ======================== AUDITORÍA ========================

  mostrar_historial_auditoria(): void {
    this.mostrar_auditoria = !this.mostrar_auditoria;
    
    if (this.mostrar_auditoria && this.auditoria.length === 0) {
      this.cargar_auditoria();
    }
  }

  cargar_auditoria(): void {
    this.load_auditoria = true;
    
    // Usar parámetros vacíos correctamente
    this._configuracionService.obtener_auditoria_configuracion('', '', '50', this.token).subscribe(
      response => {
        this.auditoria = response;
        this.load_auditoria = false;
        
        if (this.auditoria.length === 0) {
          iziToast.info({
            title: 'Información',
            message: 'No hay registros de auditoría disponibles',
            position: 'topRight'
          });
        }
      },
      error => {
        console.error('❌ Error al cargar auditoría:');
        this.load_auditoria = false;
        
        let mensajeError = 'Error al cargar historial de auditoría';
        if (error.status === 404) {
          mensajeError = 'El endpoint de auditoría no está disponible';
        } else if (error.error && error.error.detalle) {
          mensajeError += ': ' + error.error.detalle;
        }
        
        iziToast.error({
          title: 'Error',
          message: mensajeError,
          position: 'topRight'
        });
      }
    );
  }

  formatear_fecha(fecha: string): string {
    if (!fecha) return '';
    return new Date(fecha).toLocaleString('es-ES');
  }

  onFiltroChange(): void {
    setTimeout(() => {
      this.aplicar_filtros();
    }, 300);
  }

  onCheckboxFiltroChange(): void {
    this.aplicar_filtros();
  }
}