import { sessionMarker } from '../../../auth.interceptor';
import { Component, OnInit } from '@angular/core';
import { ReportesService } from '../../../services/reportes.service';
import { Router } from '@angular/router';
import { TransaccionPago, ResumenEstadoPagos, ReporteEstadoPagos } from '../../../models/reportes.model';

declare let $: any;
declare let iziToast: any;

@Component({
  standalone: false,
  selector: 'app-reporte-estado-pagos',
  templateUrl: './reporte-estado-pagos.component.html',
  styleUrls: ['./reporte-estado-pagos.component.css']
})
export class ReporteEstadoPagosComponent implements OnInit {

  public token: string = '';
  public load_data: boolean = true;
  public transacciones: TransaccionPago[] = [];
  public transacciones_filtradas: TransaccionPago[] = [];
  public resumen: ResumenEstadoPagos = {
    total_transacciones: 0,
    pagos_exitosos: 0,
    pagos_fallidos: 0,
    entregas_completadas: 0,
    ventas_canceladas: 0,
    en_proceso: 0,
    total_cobrado: 0,
    total_perdido: 0,
    clientes_afectados: 0
  };

  // Filtros
  public fecha_corte: string = '';
  public filtro_estado_pago: string = 'todos';
  public filtro_estado_venta: string = 'todos';
  public filtro_busqueda: string = '';

  // Paginación
  public page: number = 1;
  public pageSize: number = 10;

  // Estados únicos para filtros
  public estados_pago: string[] = [];
  public estados_venta: string[] = [];

  Math = Math;

  constructor(
    private _reportesService: ReportesService,
    private _router: Router
  ) {
    this.token = sessionMarker() || '';
    if (!this.token) {
      this._router.navigate(['/login']);
    }
  }

  ngOnInit(): void {
    this.inicializar_fecha();
    this.generar_reporte();
  }

  inicializar_fecha(): void {
    const hoy = new Date();
    this.fecha_corte = hoy.toISOString().split('T')[0];
  }

  generar_reporte(): void {
    if (!this.fecha_corte) {
      iziToast.warning({
        title: 'Advertencia',
        message: 'Debe seleccionar una fecha de corte',
        position: 'topRight'
      });
      return;
    }

    this.load_data = true;

    this._reportesService.reporte_estado_pagos(this.fecha_corte, this.token).subscribe(
      (response: ReporteEstadoPagos) => {

        
        this.transacciones = response.transacciones;
        this.resumen = response.resumen;
        this.transacciones_filtradas = [...this.transacciones];
        
        // Extraer estados únicos para filtros
        this.extraer_estados_unicos();
        
        this.aplicar_filtros();
        this.load_data = false;

        if (response.mensaje) {
          iziToast.info({
            title: 'Información',
            message: response.mensaje,
            position: 'topRight'
          });
        }
      },
      error => {
        console.error('Error al obtener reporte:');
        this.load_data = false;
        iziToast.error({
          title: 'Error',
          message: 'Error al cargar el reporte de estado de pagos',
          position: 'topRight'
        });
      }
    );
  }

  extraer_estados_unicos(): void {
    this.estados_pago = [...new Set(this.transacciones.map(t => t.estado_pago))].sort();
    this.estados_venta = [...new Set(this.transacciones.map(t => t.estado_venta))].sort();
  }

  aplicar_filtros(): void {
    let transacciones_temp = [...this.transacciones];

    // Filtro por estado de pago
    if (this.filtro_estado_pago !== 'todos') {
      transacciones_temp = transacciones_temp.filter(t => 
        t.estado_pago === this.filtro_estado_pago
      );
    }

    // Filtro por estado de venta
    if (this.filtro_estado_venta !== 'todos') {
      transacciones_temp = transacciones_temp.filter(t => 
        t.estado_venta === this.filtro_estado_venta
      );
    }

    // Filtro de búsqueda
    if (this.filtro_busqueda.trim()) {
      const busqueda = this.filtro_busqueda.toLowerCase().trim();
      transacciones_temp = transacciones_temp.filter(t => 
        t.nventa.toLowerCase().includes(busqueda) ||
        t.cliente.toLowerCase().includes(busqueda) ||
        t.email.toLowerCase().includes(busqueda) ||
        (t.pais && t.pais.toLowerCase().includes(busqueda))
      );
    }

    this.transacciones_filtradas = transacciones_temp;
    this.page = 1; // Reiniciar paginación
  }

  limpiar_filtros(): void {
    this.filtro_estado_pago = 'todos';
    this.filtro_estado_venta = 'todos';
    this.filtro_busqueda = '';
    this.aplicar_filtros();
  }

  // ================= EXPORTACIONES =================

  exportar_csv(): void {
    if (this.transacciones_filtradas.length === 0) {
      iziToast.warning({
        title: 'Sin datos',
        message: 'No hay transacciones para exportar',
        position: 'topRight'
      });
      return;
    }

    try {
      // Cabeceras del CSV
      const headers = [
        'ID Venta',
        'Número Venta',
        'Fecha',
        'Cliente',
        'Email',
        'País',
        'Total Venta',
        'Estado Pago',
        'Estado Venta',
        'Método Pago',
        'Días Transcurridos',
        'Teléfono'
      ];

      // Preparar datos
      const csvData = this.transacciones_filtradas.map(t => [
        t.ventaid,
        `"${t.nventa}"`,
        `"${this.formatear_fecha(t.fecha)}"`,
        `"${t.cliente}"`,
        `"${t.email}"`,
        `"${t.pais || 'No especificado'}"`,
        t.total_venta,
        `"${t.estado_pago}"`,
        `"${t.estado_venta}"`,
        `"${t.metodo_pago}"`,
        t.dias_transcurridos,
        `"${this.obtener_telefono_seguro(t)}"`
      ]);

      // Construir contenido CSV
      const csvContent = [
        headers.join(','),
        ...csvData.map(row => row.join(','))
      ].join('\n');

      // Crear y descargar archivo
      const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      
      link.setAttribute('href', url);
      link.setAttribute('download', `estado_pagos_${this.fecha_corte}.csv`);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      iziToast.success({
        title: '¡CSV Generado!',
        message: 'Archivo descargado correctamente',
        position: 'topRight'
      });

    } catch (error) {
      console.error('Error al exportar CSV:');
      iziToast.error({
        title: 'Error',
        message: 'Error al generar el archivo CSV',
        position: 'topRight'
      });
    }
  }

  async generar_pdf(): Promise<void> {
    if (this.transacciones_filtradas.length === 0) {
      iziToast.warning({
        title: 'Sin datos',
        message: 'No hay transacciones para generar PDF',
        position: 'topRight'
      });
      return;
    }

    try {
      // Crear documento PDF en orientación horizontal
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([
        import('jspdf'), import('jspdf-autotable')
      ]);
      const doc = new jsPDF('l', 'mm', 'a4');
      
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      let yPosition = 20;

      // ================= ENCABEZADO =================
      doc.setFillColor(255, 193, 7);
      doc.rect(15, 10, pageWidth - 30, 25, 'F');
      
      // Título principal
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(0, 0, 0);
      doc.text('REPORTE DE ESTADO DE PAGOS PAYPAL', pageWidth / 2, 25, { align: 'center' });
      
      yPosition = 45;

      // ================= INFORMACIÓN DEL REPORTE =================
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.text('INFORMACIÓN DEL REPORTE', 20, yPosition);
      yPosition += 8;

      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.text(`Fecha de Corte: ${this.formatear_fecha_simple(this.fecha_corte)}`, 20, yPosition);
      doc.text(`Generado: ${new Date().toLocaleDateString('es-ES')} ${new Date().toLocaleTimeString('es-ES')}`, pageWidth - 80, yPosition);
      yPosition += 6;
      
      doc.text(`Estado de Pago: ${this.filtro_estado_pago === 'todos' ? 'Todos' : this.filtro_estado_pago}`, 20, yPosition);
      doc.text(`Estado de Venta: ${this.filtro_estado_venta === 'todos' ? 'Todos' : this.filtro_estado_venta}`, pageWidth - 120, yPosition);
      yPosition += 15;

      // ================= RESUMEN EJECUTIVO =================
      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.text('RESUMEN EJECUTIVO', 20, yPosition);
      yPosition += 10;

      const resumenTableData = [
        ['Total de Transacciones', this.resumen.total_transacciones.toString()],
        ['Pagos Exitosos', this.resumen.pagos_exitosos.toString()],
        ['Pagos Fallidos', this.resumen.pagos_fallidos.toString()],
        ['Total Cobrado', this.formatear_moneda(this.resumen.total_cobrado)],
        ['Total Perdido', this.formatear_moneda(this.resumen.total_perdido)],
        ['Clientes Afectados', this.resumen.clientes_afectados.toString()]
      ];

      autoTable(doc, {
        startY: yPosition,
        head: [['Concepto', 'Valor']],
        body: resumenTableData,
        theme: 'grid',
        headStyles: { 
          fillColor: [255, 193, 7],
          textColor: [0, 0, 0],
          fontSize: 11,
          fontStyle: 'bold'
        },
        bodyStyles: { fontSize: 10 },
        columnStyles: {
          0: { cellWidth: 80, fontStyle: 'bold' },
          1: { cellWidth: 60, halign: 'center' }
        },
        margin: { left: 20 }
      });

      yPosition = (doc as any).lastAutoTable.finalY + 15;

      // ================= NUEVA PÁGINA PARA DETALLE =================
      doc.addPage();
      yPosition = 20;

      doc.setFontSize(16);
      doc.setFont('helvetica', 'bold');
      doc.text('DETALLE DE TRANSACCIONES', 20, yPosition);
      yPosition += 15;

      // Preparar datos de la tabla principal
      const tableHeaders = ['Venta', 'Cliente', 'Email', 'Estado Pago', 'Estado Venta', 'Total', 'Días'];
      const tableData = this.transacciones_filtradas.map(transaccion => [
        this.truncar_texto(transaccion.nventa, 15),
        this.truncar_texto(transaccion.cliente, 25),
        this.truncar_texto(transaccion.email, 30),
        transaccion.estado_pago,
        transaccion.estado_venta,
        this.formatear_moneda_corta(transaccion.total_venta),
        transaccion.dias_transcurridos.toString()
      ]);

      autoTable(doc, {
        startY: yPosition,
        head: [tableHeaders],
        body: tableData,
        theme: 'striped',
        headStyles: { 
          fillColor: [255, 193, 7],
          textColor: [0, 0, 0],
          fontSize: 9,
          fontStyle: 'bold'
        },
        bodyStyles: { fontSize: 8, cellPadding: 3 },
        columnStyles: {
          0: { cellWidth: 35 },
          1: { cellWidth: 45 },
          2: { cellWidth: 50 },
          3: { cellWidth: 25 },
          4: { cellWidth: 25 },
          5: { cellWidth: 25, halign: 'right' },
          6: { cellWidth: 20, halign: 'center' }
        },
        margin: { left: 20, right: 20 },
        didDrawPage: (data) => {
          // Pie de página
          doc.setFontSize(8);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(128, 128, 128);
          const pageNumber = doc.getCurrentPageInfo().pageNumber;
          doc.text(
            `Página ${pageNumber} - Reporte generado el ${new Date().toLocaleDateString('es-ES')}`, 
            pageWidth / 2, 
            pageHeight - 10, 
            { align: 'center' }
          );
        }
      });

      // Generar nombre de archivo
      const fechaActual = new Date().toISOString().split('T')[0];
      const fileName = `Estado_Pagos_${fechaActual}.pdf`;
      
      // Descargar PDF
      doc.save(fileName);

      iziToast.success({
        title: '¡PDF Generado!',
        message: `Archivo descargado: ${fileName}`,
        position: 'topRight'
      });

    } catch (error) {
      console.error('Error al generar PDF:');
      iziToast.error({
        title: 'Error',
        message: 'Error al generar el archivo PDF',
        position: 'topRight'
      });
    }
  }

  // ================= MÉTODOS AUXILIARES =================

  formatear_fecha_simple(fecha: string): string {
    if (!fecha) return 'N/A';
    return new Date(fecha).toLocaleDateString('es-ES');
  }

  formatear_moneda_corta(cantidad: number): string {
    return new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0
    }).format(cantidad || 0);
  }

  truncar_texto(texto: string, longitud: number): string {
    if (!texto) return 'N/A';
    return texto.length > longitud ? texto.substring(0, longitud) + '...' : texto;
  }

  // ================= MÉTODOS EXISTENTES =================

  // Métodos de formateo
  formatear_fecha(fecha: string): string {
    return new Date(fecha).toLocaleDateString('es-ES', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  formatear_moneda(valor: number): string {
    return new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: 'USD'
    }).format(valor || 0);
  }

  // Métodos para clases CSS
  get_badge_estado_pago(estado: string): string {
    switch (estado) {
      case 'Pagado': return 'badge-success';
      case 'Error de Pago': return 'badge-danger';
      default: return 'badge-secondary';
    }
  }

  get_badge_estado_venta(estado: string): string {
    switch (estado) {
      case 'Completado': return 'badge-success';
      case 'Entregado': return 'badge-success';
      case 'En Envío': return 'badge-info';
      case 'En Preparación': return 'badge-warning';
      case 'Procesando': return 'badge-secondary';
      case 'Cancelado': return 'badge-danger';
      default: return 'badge-light';
    }
  }

  get_color_riesgo(dias: number): string {
    if (dias <= 7) return 'text-success';
    if (dias <= 30) return 'text-warning';
    return 'text-danger';
  }

  calcular_porcentaje_exitoso(): number {
    if (this.resumen.total_transacciones === 0) return 0;
    return (this.resumen.pagos_exitosos / this.resumen.total_transacciones) * 100;
  }

  calcular_porcentaje_fallido(): number {
    if (this.resumen.total_transacciones === 0) return 0;
    return (this.resumen.pagos_fallidos / this.resumen.total_transacciones) * 100;
  }

  obtener_telefono_seguro(transaccion: TransaccionPago): string {
    return transaccion.telefono || 'No disponible';
  }

  // Navegación
  regresar(): void {
    this._router.navigate(['/panel/reportes']);
  }
}