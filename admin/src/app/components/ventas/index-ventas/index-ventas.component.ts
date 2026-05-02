import { Component, OnInit } from '@angular/core';
import { AdminService } from '../../../services/admin.service';
import { WebSocketService } from '../../../services/websocket.service';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

declare var iziToast: any;
declare var $: any;

@Component({
  selector: 'app-index-ventas',
  templateUrl: './index-ventas.component.html',
  styleUrls: ['./index-ventas.component.css']
})
export class IndexVentasComponent implements OnInit {

  desde: any | null = null;
  hasta: any | null = null;
  ventas: Array<any> = [];
  page = 1;
  pageSize = 5; 
  estados: any[] = [];
  nota_estado: string = '';
  ventaSeleccionada: any = null;
  estadoSeleccionado: any = null;
  mostrarModal: boolean = false;

  private actualizacionInterval: any;
  private ultimaActualizacion: Date = new Date();

  constructor(
    private _adminService: AdminService,
    private _webSocketService: WebSocketService
  ) { }

  ngOnInit(): void {
    this.obtenerEstados();
    this.cargarVentas();
    this.configurarActualizacionAutomatica();
  }

  ngOnDestroy(): void {
    // Limpiar intervalos y conexiones
    if (this.actualizacionInterval) {
      clearInterval(this.actualizacionInterval);
    }
    this._webSocketService.disconnect();
  }

  cargarVentas(): void {
    this._adminService.obtenerVentas(this.desde, this.hasta).subscribe(
      (response: any) => {
        this.ventas = response || [];
        this.ultimaActualizacion = new Date();
        console.log(`📊 ${this.ventas.length} ventas cargadas`);
      },
      (error: any) => {
        console.error('Error al obtener ventas:', error);
        iziToast.error({
          title: 'Error',
          message: 'Error al cargar las ventas',
          position: 'topRight'
        });
      }
    );
  }

  configurarActualizacionAutomatica(): void {
    // Escuchar nuevas ventas via WebSocket
    this._webSocketService.onNuevaVenta().subscribe(
      (nuevaVenta) => {
        console.log('🔔 Nueva venta recibida via WebSocket:', nuevaVenta);
        
        // Mostrar notificación
        iziToast.info({
          title: '🛒 Nueva Venta',
          message: `Venta #${nuevaVenta.ventaid} registrada`,
          position: 'topRight',
          timeout: 5000
        });
        
        // Recargar ventas para mostrar la nueva
        this.cargarVentas();
      },
      (error) => {
        console.error('Error en WebSocket:', error);
      }
    );

    // 🚀 NUEVO: Actualización automática cada 30 segundos como respaldo
    this.actualizacionInterval = setInterval(() => {
      this.actualizacionSilenciosa();
    }, 30000); // 30 segundos

    console.log('✅ Actualización automática de ventas configurada');
  }

  private actualizacionSilenciosa(): void {
    this._adminService.obtenerVentas(this.desde, this.hasta).subscribe(
      (response: any) => {
        const ventasNuevas = response || [];
        
        // Verificar si hay ventas nuevas
        if (ventasNuevas.length > this.ventas.length) {
          const cantidadNuevas = ventasNuevas.length - this.ventas.length;
          
          // Mostrar notificación solo si hay ventas nuevas
          if (cantidadNuevas > 0) {
            iziToast.info({
              title: '🔄 Actualización',
              message: `${cantidadNuevas} venta(s) nueva(s) detectada(s)`,
              position: 'topRight',
              timeout: 3000
            });
          }
          
          this.ventas = ventasNuevas;
          this.ultimaActualizacion = new Date();
        }
      },
      (error) => {
        console.error('Error en actualización automática:', error);
      }
    );
  }

  abrirModalNota(venta: any, estado: any) {
    console.log('Abriendo modal'); // Debug
    this.ventaSeleccionada = venta;
    this.estadoSeleccionado = estado;
    this.nota_estado = '';
    this.mostrarModal = true;
  }

  cerrarModal() {
    console.log('Cerrando modal'); // Debug
    this.mostrarModal = false;
    this.nota_estado = '';
    this.ventaSeleccionada = null;
    this.estadoSeleccionado = null;
  }

  confirmarCambioEstado() {
    if (this.ventaSeleccionada && this.estadoSeleccionado) {
        this.actualizarEstado(
            this.ventaSeleccionada,
            this.estadoSeleccionado.estadoid,
            this.nota_estado
        );
        this.cerrarModal();
    }
  }

  obtenerEstados() {
    this._adminService.obtenerEstadosVenta().subscribe(
      response => {
        this.estados = response;
      },
      error => {
        console.error('Error al obtener estados:', error);
      }
    );
  }

  actualizarEstado(venta: any, estadoid: number, nota: string) {
    this._adminService.actualizarEstadoVenta(venta.ventaid, { estadoid, nota_estado: nota }).subscribe(
        response => {
            iziToast.success({
                title: 'OK',
                message: 'Estado actualizado correctamente',
                position: 'topRight'
            });
            this.cargarVentas();
        },
        error => {
            console.error('Error al actualizar estado:', error);
            iziToast.error({
                title: 'ERROR',
                message: 'Error al actualizar el estado',
                position: 'topRight'
            });
        }
    );
  }  

  filtrar() {
    console.log('🔍 Filtrando ventas manualmente...');
    this.cargarVentas(); // Usar el nuevo método
  }

  actualizarManualmente(): void {
    console.log('🔄 Actualizando ventas manualmente...');
    this.cargarVentas();
    
    iziToast.success({
      title: '✅ Actualizado',
      message: 'Ventas actualizadas correctamente',
      position: 'topRight',
      timeout: 2000
    });
  }

}
