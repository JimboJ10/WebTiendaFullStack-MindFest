import { sessionMarker } from '../../../auth.interceptor';
import { Component, OnInit } from '@angular/core';
import { ReportesService } from '../../../services/reportes.service';
import { ReporteMovimientos, MovimientoInventario } from '../../../models/reportes.model';
import Swal from 'sweetalert2';

declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-reporte-movimientos-inventario',
  templateUrl: './reporte-movimientos-inventario.component.html',
  styleUrls: ['./reporte-movimientos-inventario.component.css']
})
export class ReporteMovimientosInventarioComponent implements OnInit {

  public token: string;
  public reporte: ReporteMovimientos | null = null;
  public productos: any[] = [];
  public load_data = false;
  public load_productos = false;
  public filtros = {
    fecha_inicio: new Date(new Date().setMonth(new Date().getMonth() - 1)).toISOString().split('T')[0],
    fecha_fin: new Date().toISOString().split('T')[0],
    tipo_movimiento: 'todos',
    productoid: '',
    limite: '100'
  };
  public page = 1;
  public pageSize = 15;
  
  public Math = Math;

  constructor(
    private _reportesService: ReportesService
  ) {
    this.token = sessionMarker() || '';
  }

  ngOnInit(): void {
    this.cargar_productos();
    this.generar_reporte();
  }

  cargar_productos() {
    this.load_productos = true;
    
    this._reportesService.obtener_productos(this.token).subscribe(
      response => {
        this.productos = response || [];
        this.load_productos = false;
      },
      error => {
        console.error('Error al cargar productos:');
        this.productos = [];
        this.load_productos = false;
      }
    );
  }

  generar_reporte() {
    this.load_data = true;
    
    this._reportesService.reporte_movimientos_inventario(
      this.filtros.fecha_inicio,
      this.filtros.fecha_fin,
      this.filtros.tipo_movimiento,
      this.filtros.productoid,
      this.token
    ).subscribe(
      response => {
        this.reporte = response;
        this.load_data = false;
        
        if ((response as any).mensaje && response.movimientos.length === 0) {
          Swal.fire({
            icon: 'info',
            title: 'Información',
            text: (response as any).mensaje,
            toast: true,
            position: 'top-end',
            showConfirmButton: false,
            timer: 3000
          });
        }
      },
      error => {
        console.error('Error en reporte de movimientos:');
        this.load_data = false;
        this.reporte = null;
        Swal.fire({
          icon: 'error',
          title: 'Error',
          text: 'Error al generar el reporte: ' + (error.error?.message || error.message),
          toast: true,
          position: 'top-end',
          showConfirmButton: false,
          timer: 5000
        });
      }
    );
  }

  async exportar_excel(): Promise<void> {
    if (!this.hayDatos) {
      Swal.fire({
        icon: 'warning',
        title: 'Sin datos',
        text: 'No hay datos para exportar',
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 3000
      });
      return;
    }

    try {
      // Mostrar loading
      Swal.fire({
        title: 'Generando Excel...',
        text: 'Por favor espere',
        allowOutsideClick: false,
        showConfirmButton: false,
        willOpen: () => {
          Swal.showLoading();
        }
      });

      // Crear libro de trabajo
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      
      // ================= HOJA DE RESUMEN =================
      const resumenData = [
        ['REPORTE DE MOVIMIENTOS DE INVENTARIO'],
        [''],
        ['Información del Reporte'],
        ['Período:', `${this.formatear_fecha_simple(this.filtros.fecha_inicio)} al ${this.formatear_fecha_simple(this.filtros.fecha_fin)}`],
        ['Tipo de Movimiento:', this.obtener_texto_filtro_tipo()],
        ['Producto:', this.obtener_texto_filtro_producto()],
        ['Fecha de Generación:', new Date().toLocaleDateString('es-ES')],
        ['Hora de Generación:', new Date().toLocaleTimeString('es-ES')],
        [''],
        ['RESUMEN EJECUTIVO'],
        ['Total de Movimientos', this.resumenSeguro.total_movimientos],
        ['Total de Entradas', this.resumenSeguro.total_entradas],
        ['Total de Salidas', this.resumenSeguro.total_salidas],
        ['Productos Afectados', this.resumenSeguro.productos_afectados],
        ['Valor Total de Movimientos', this.resumenSeguro.valor_total_movimientos],
        [''],
        ['DISTRIBUCIÓN POR TIPO DE MOVIMIENTO']
      ];

      // Agregar distribución por tipo
      this.movimientos_por_tipo.forEach(item => {
        resumenData.push([item.tipo, item.cantidad, `${item.porcentaje.toFixed(1)}%`]);
      });

      const wsResumen = XLSX.utils.aoa_to_sheet(resumenData);
      
      // Aplicar estilos a la hoja de resumen
      wsResumen['!cols'] = [
        { width: 30 }, 
        { width: 25 }, 
        { width: 15 }
      ];

      XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen');

      // ================= HOJA DE MOVIMIENTOS =================
      const movimientosHeaders = [
        'Fecha y Hora',
        'Tipo de Movimiento', 
        'Producto', 
        'Cantidad', 
        'Dirección',
        'Precio Unitario (USD)',
        'Valor Total (USD)',
        'Cliente/Proveedor',
        'Referencia',
        'Observaciones'
      ];
      
      const movimientosData = this.movimientosSeguras.map(movimiento => [
        this.formatear_fecha(movimiento.fecha),
        movimiento.tipo_movimiento,
        movimiento.producto,
        movimiento.cantidad,
        movimiento.direccion,
        movimiento.precio_unitario || 0,
        movimiento.valor_total || 0,
        this.obtener_contacto_seguro(movimiento),
        movimiento.referencia || 'N/A',
        '' // Columna para observaciones manual
      ]);

      const wsMovimientos = XLSX.utils.aoa_to_sheet([movimientosHeaders, ...movimientosData]);
      
      // Aplicar estilos a la hoja de movimientos
      wsMovimientos['!cols'] = [
        { width: 18 }, // Fecha
        { width: 18 }, // Tipo
        { width: 35 }, // Producto
        { width: 12 }, // Cantidad
        { width: 12 }, // Dirección
        { width: 15 }, // Precio
        { width: 15 }, // Valor Total
        { width: 25 }, // Contacto
        { width: 15 }, // Referencia
        { width: 20 }  // Observaciones
      ];

      XLSX.utils.book_append_sheet(wb, wsMovimientos, 'Detalle de Movimientos');

      // ================= HOJA DE ANÁLISIS =================
      const analisisData = [
        ['ANÁLISIS DE MOVIMIENTOS'],
        [''],
        ['PRODUCTOS MÁS MOVIDOS'],
        ['Producto', 'Total Movimientos', 'Total Cantidad']
      ];

      // Calcular productos más movidos
      const productosMovimientos = this.calcular_productos_mas_movidos();
      productosMovimientos.forEach(prod => {
        analisisData.push([prod.producto, prod.movimientos, prod.cantidad_total]);
      });

      analisisData.push([''], ['MOVIMIENTOS POR FECHA'], ['Fecha', 'Cantidad de Movimientos']);

      // Calcular movimientos por fecha
      const movimientosPorFecha = this.calcular_movimientos_por_fecha();
      movimientosPorFecha.forEach(item => {
        analisisData.push([item.fecha, item.cantidad]);
      });

      const wsAnalisis = XLSX.utils.aoa_to_sheet(analisisData);
      wsAnalisis['!cols'] = [{ width: 35 }, { width: 20 }, { width: 20 }];

      XLSX.utils.book_append_sheet(wb, wsAnalisis, 'Análisis');

      // Generar nombre de archivo
      const fechaActual = new Date().toISOString().split('T')[0];
      const fileName = `Reporte_Movimientos_Inventario_${fechaActual}_${this.filtros.fecha_inicio}_${this.filtros.fecha_fin}.xlsx`;
      
      // Descargar archivo
      XLSX.writeFile(wb, fileName);

      // Cerrar loading y mostrar éxito
      Swal.fire({
        icon: 'success',
        title: '¡Excel Generado!',
        text: `Archivo descargado: ${fileName}`,
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 4000
      });

    } catch (error) {
      console.error('Error al generar Excel:');
      Swal.fire({
        icon: 'error',
        title: 'Error',
        text: 'Error al generar el archivo Excel',
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 5000
      });
    }
  }

  async generar_pdf(): Promise<void> {
    if (!this.hayDatos) {
      Swal.fire({
        icon: 'warning',
        title: 'Sin datos',
        text: 'No hay datos para generar PDF',
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 3000
      });
      return;
    }

    try {
      // Mostrar loading
      Swal.fire({
        title: 'Generando PDF...',
        text: 'Por favor espere',
        allowOutsideClick: false,
        showConfirmButton: false,
        willOpen: () => {
          Swal.showLoading();
        }
      });

      // Crear documento PDF en orientación horizontal
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([
        import('jspdf'), import('jspdf-autotable')
      ]);
      const doc = new jsPDF('l', 'mm', 'a4');
      
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      let yPosition = 20;

      // ================= ENCABEZADO =================
      // Logo o ícono (opcional)
      doc.setFillColor(59, 130, 246);
      doc.rect(20, 10, pageWidth - 40, 25, 'F');
      
      // Título principal
      doc.setFontSize(20);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(255, 255, 255);
      doc.text('REPORTE DE MOVIMIENTOS DE INVENTARIO', pageWidth / 2, 25, { align: 'center' });
      
      doc.setTextColor(0, 0, 0);
      yPosition = 45;

      // ================= INFORMACIÓN DEL REPORTE =================
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.text('INFORMACIÓN DEL REPORTE', 20, yPosition);
      yPosition += 8;

      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.text(`Período: ${this.formatear_fecha_simple(this.filtros.fecha_inicio)} al ${this.formatear_fecha_simple(this.filtros.fecha_fin)}`, 20, yPosition);
      doc.text(`Generado: ${new Date().toLocaleDateString('es-ES')} ${new Date().toLocaleTimeString('es-ES')}`, pageWidth - 80, yPosition);
      yPosition += 6;
      
      doc.text(`Tipo de Movimiento: ${this.obtener_texto_filtro_tipo()}`, 20, yPosition);
      doc.text(`Producto: ${this.obtener_texto_filtro_producto()}`, pageWidth - 150, yPosition);
      yPosition += 15;

      // ================= RESUMEN EJECUTIVO =================
      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.text('RESUMEN EJECUTIVO', 20, yPosition);
      yPosition += 10;

      // Crear tabla de resumen con diseño atractivo
      const resumenTableData = [
        ['Total de Movimientos', this.formatear_numero(this.resumenSeguro.total_movimientos)],
        ['Total de Entradas', this.formatear_numero(this.resumenSeguro.total_entradas)],
        ['Total de Salidas', this.formatear_numero(this.resumenSeguro.total_salidas)],
        ['Productos Afectados', this.formatear_numero(this.resumenSeguro.productos_afectados)],
        ['Valor Total de Movimientos', this.formatear_moneda(this.resumenSeguro.valor_total_movimientos)]
      ];

      autoTable(doc, {
        startY: yPosition,
        head: [['Concepto', 'Valor']],
        body: resumenTableData,
        theme: 'grid',
        headStyles: { 
          fillColor: [59, 130, 246],
          textColor: [255, 255, 255],
          fontSize: 11,
          fontStyle: 'bold'
        },
        bodyStyles: {
          fontSize: 10
        },
        columnStyles: {
          0: { cellWidth: 80, fontStyle: 'bold' },
          1: { cellWidth: 60, halign: 'center' }
        },
        margin: { left: 20 }
      });

      yPosition = (doc as any).lastAutoTable.finalY + 15;

      // ================= DISTRIBUCIÓN POR TIPO =================
      if (yPosition > pageHeight - 60) {
        doc.addPage();
        yPosition = 20;
      }

      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.text('DISTRIBUCIÓN POR TIPO DE MOVIMIENTO', 20, yPosition);
      yPosition += 10;

      const distribucionData = this.movimientos_por_tipo.map(item => [
        item.tipo,
        this.formatear_numero(item.cantidad),
        `${item.porcentaje.toFixed(1)}%`
      ]);

      autoTable(doc, {
        startY: yPosition,
        head: [['Tipo de Movimiento', 'Cantidad', 'Porcentaje']],
        body: distribucionData,
        theme: 'striped',
        headStyles: { 
          fillColor: [16, 185, 129],
          textColor: [255, 255, 255],
          fontSize: 11
        },
        bodyStyles: {
          fontSize: 10
        },
        columnStyles: {
          0: { cellWidth: 60 },
          1: { cellWidth: 30, halign: 'center' },
          2: { cellWidth: 30, halign: 'center' }
        },
        margin: { left: 20 }
      });

      yPosition = (doc as any).lastAutoTable.finalY + 15;

      // ================= NUEVA PÁGINA PARA DETALLE =================
      doc.addPage();
      yPosition = 20;

      doc.setFontSize(16);
      doc.setFont('helvetica', 'bold');
      doc.text('DETALLE DE MOVIMIENTOS', 20, yPosition);
      yPosition += 15;

      // Preparar datos de la tabla principal
      const tableHeaders = ['Fecha', 'Tipo', 'Producto', 'Cant.', 'Dirección', 'Valor', 'Contacto'];
      const tableData = this.movimientosSeguras.map(movimiento => [
        this.formatear_fecha_corta(movimiento.fecha),
        movimiento.tipo_movimiento,
        this.truncar_texto(movimiento.producto, 30),
        this.formatear_numero(movimiento.cantidad),
        movimiento.direccion,
        movimiento.valor_total ? this.formatear_moneda_corta(movimiento.valor_total) : '-',
        this.truncar_texto(this.obtener_contacto_seguro(movimiento), 25)
      ]);

      autoTable(doc, {
        startY: yPosition,
        head: [tableHeaders],
        body: tableData,
        theme: 'striped',
        headStyles: { 
          fillColor: [59, 130, 246],
          textColor: [255, 255, 255],
          fontSize: 9,
          fontStyle: 'bold'
        },
        bodyStyles: {
          fontSize: 8,
          cellPadding: 3
        },
        columnStyles: {
          0: { cellWidth: 25 },
          1: { cellWidth: 25 },
          2: { cellWidth: 50 },
          3: { cellWidth: 20, halign: 'center' },
          4: { cellWidth: 25, halign: 'center' },
          5: { cellWidth: 25, halign: 'right' },
          6: { cellWidth: 40 }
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
      const fileName = `Reporte_Movimientos_Inventario_${fechaActual}.pdf`;
      
      // Descargar PDF
      doc.save(fileName);

      // Cerrar loading y mostrar éxito
      Swal.fire({
        icon: 'success',
        title: '¡PDF Generado!',
        text: `Archivo descargado: ${fileName}`,
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 4000
      });

    } catch (error) {
      console.error('Error al generar PDF:');
      Swal.fire({
        icon: 'error',
        title: 'Error',
        text: 'Error al generar el archivo PDF',
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 5000
      });
    }
  }

  // ================= MÉTODOS AUXILIARES =================
  
  calcular_productos_mas_movidos(): any[] {
    const productosMap = new Map();
    
    this.movimientosSeguras.forEach(movimiento => {
      const key = movimiento.producto;
      if (productosMap.has(key)) {
        const existing = productosMap.get(key);
        existing.movimientos++;
        existing.cantidad_total += movimiento.cantidad;
      } else {
        productosMap.set(key, {
          producto: movimiento.producto,
          movimientos: 1,
          cantidad_total: movimiento.cantidad
        });
      }
    });

    return Array.from(productosMap.values())
      .sort((a, b) => b.movimientos - a.movimientos)
      .slice(0, 10);
  }

  calcular_movimientos_por_fecha(): any[] {
    const fechasMap = new Map();
    
    this.movimientosSeguras.forEach(movimiento => {
      const fecha = this.formatear_fecha_simple(movimiento.fecha);
      if (fechasMap.has(fecha)) {
        fechasMap.set(fecha, fechasMap.get(fecha) + 1);
      } else {
        fechasMap.set(fecha, 1);
      }
    });

    return Array.from(fechasMap.entries())
      .map(([fecha, cantidad]) => ({ fecha, cantidad }))
      .sort((a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime());
  }

  obtener_texto_filtro_tipo(): string {
    switch (this.filtros.tipo_movimiento) {
      case 'todos': return 'Todos los tipos';
      case 'venta': return 'Solo Ventas';
      case 'compra': return 'Solo Compras';
      case 'ajuste': return 'Solo Ajustes';
      case 'devolucion': return 'Solo Devoluciones';
      default: return 'Todos los tipos';
    }
  }

  obtener_texto_filtro_producto(): string {
    if (!this.filtros.productoid) return 'Todos los productos';
    const producto = this.productos.find(p => p.productoid === this.filtros.productoid);
    return producto ? producto.titulo : 'Producto seleccionado';
  }

  formatear_fecha_simple(fecha: string): string {
    if (!fecha) return 'N/A';
    return new Date(fecha).toLocaleDateString('es-ES');
  }

  formatear_fecha_corta(fecha: string): string {
    if (!fecha) return 'N/A';
    return new Date(fecha).toLocaleDateString('es-ES', {
      day: '2-digit',
      month: '2-digit'
    });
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

  // ================= GETTERS Y MÉTODOS EXISTENTES =================
  
  get hayDatos(): boolean {
    return !!(this.reporte?.movimientos && this.reporte.movimientos.length > 0);
  }

  get movimientosSeguras(): MovimientoInventario[] {
    return this.reporte?.movimientos || [];
  }

  get resumenSeguro() {
    return this.reporte?.resumen || {
      total_movimientos: 0,
      total_entradas: 0,
      total_salidas: 0,
      productos_afectados: 0,
      valor_total_movimientos: 0
    };
  }

  get_badge_movimiento(tipo_movimiento: string): string {
    switch (tipo_movimiento.toLowerCase()) {
      case 'venta': return 'badge-danger';
      case 'compra': return 'badge-success';
      case 'cancelacion': return 'badge-warning';
      case 'ajuste': return 'badge-warning';
      case 'devolucion': return 'badge-info';
      default: return 'badge-secondary';
    }
  }

  get_icono_movimiento(tipo_movimiento: string): string {
    switch (tipo_movimiento.toLowerCase()) {
      case 'venta': return 'fa-arrow-down';
      case 'compra': return 'fa-arrow-up';
      case 'cancelacion': return 'fa-undo';
      case 'ajuste': return 'fa-edit';
      case 'devolucion': return 'fa-undo';
      default: return 'fa-exchange-alt';
    }
  }

  get_color_direccion(direccion: string): string {
    return direccion === 'Entrada' ? 'text-success' : 'text-danger';
  }

  formatear_fecha(fecha: string): string {
    if (!fecha) return 'N/A';
    return new Date(fecha).toLocaleDateString('es-ES', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  formatear_moneda(cantidad: number): string {
    return new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: 'USD'
    }).format(cantidad || 0);
  }

  formatear_numero(numero: number): string {
    return new Intl.NumberFormat('es-ES').format(numero || 0);
  }

  get movimientos_por_tipo() {
    const tiposReales = ['Venta', 'Cancelacion', 'Compra', 'Ajuste'];
    
    return tiposReales.map(tipo => {
      const movimientosDeTipo = this.movimientosSeguras.filter(m => m.tipo_movimiento === tipo);
      return {
        tipo,
        cantidad: movimientosDeTipo.length,
        porcentaje: this.movimientosSeguras.length > 0 ? 
          (movimientosDeTipo.length / this.movimientosSeguras.length) * 100 : 0
      };
    }).filter(item => item.cantidad > 0);
  }

  get movimientos_recientes(): MovimientoInventario[] {
    return this.movimientosSeguras.slice(0, 5);
  }

  obtener_contacto_seguro(movimiento: MovimientoInventario): string {
    return movimiento.cliente || movimiento.proveedor || 'N/A';
  }

  obtener_clase_progreso(tipo: string): string {
    switch (tipo.toLowerCase()) {
      case 'venta': return 'bg-danger';
      case 'cancelacion': return 'bg-warning';
      case 'compra': return 'bg-success';
      case 'ajuste': return 'bg-info';
      case 'devolucion': return 'bg-secondary';
      default: return 'bg-primary';
    }
  }

  obtener_color_tipo(tipo: string): string {
    switch (tipo.toLowerCase()) {
      case 'venta': return '#dc3545';
      case 'cancelacion': return '#ffc107';
      case 'compra': return '#28a745';
      case 'ajuste': return '#17a2b8';
      case 'devolucion': return '#6c757d';
      default: return '#007bff';
    }
  }
}