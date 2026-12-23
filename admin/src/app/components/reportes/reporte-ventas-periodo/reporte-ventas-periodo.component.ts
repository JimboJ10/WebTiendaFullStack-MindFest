import { sessionMarker } from '../../../auth.interceptor';
import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ReportesService } from '../../../services/reportes.service';
import { ReporteVentasPeriodo } from '../../../models/reportes.model';
import Swal from 'sweetalert2';

declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-reporte-ventas-periodo',
  templateUrl: './reporte-ventas-periodo.component.html',
  styleUrls: ['./reporte-ventas-periodo.component.css']
})
export class ReporteVentasPeriodoComponent implements OnInit {

  public token: string;
  public reporte: ReporteVentasPeriodo | null = null;
  public load_data = false;
  public fecha_inicio = new Date(new Date().setMonth(new Date().getMonth() - 1)).toISOString().split('T')[0];
  public fecha_fin = new Date().toISOString().split('T')[0];
  public page = 1;
  public pageSize = 10;

  constructor(
    private _reportesService: ReportesService,
    private _router: Router
  ) {
    this.token = sessionMarker() || '';
  }

  ngOnInit(): void {
    this.generar_reporte();
  }

  regresar() {
    this._router.navigate(['/panel/reportes']);
  }

  generar_reporte() {
    if (!this.validar_fechas()) return;
    
    this.load_data = true;
    this._reportesService.reporte_ventas_periodo(this.fecha_inicio, this.fecha_fin, 'general', this.token).subscribe(
      response => {
        this.reporte = response;
        this.load_data = false;
        
        if (!this.hayDatos) {
          Swal.fire({
            icon: 'info',
            title: 'Sin resultados',
            text: 'No se encontraron ventas en el período seleccionado',
            confirmButtonColor: '#11998e'
          });
        } else {
          iziToast.success({
            title: 'Reporte generado',
            message: `Se encontraron ${this.reporte?.ventas?.length || 0} ventas`,
            position: 'topRight'
          });
        }
      },
      error => {
        console.error('Error al generar reporte:');
        this.load_data = false;
        this.reporte = null;
        
        Swal.fire({
          icon: 'error',
          title: 'Error al generar reporte',
          text: error.error?.error || 'Error en el servidor',
          confirmButtonColor: '#ef4444'
        });
      }
    );
  }

  validar_fechas(): boolean {
    if (!this.fecha_inicio || !this.fecha_fin) {
      Swal.fire({
        icon: 'warning',
        title: 'Fechas requeridas',
        text: 'Por favor selecciona las fechas de inicio y fin',
        confirmButtonColor: '#f59e0b'
      });
      return false;
    }

    if (this.fecha_inicio > this.fecha_fin) {
      Swal.fire({
        icon: 'warning',
        title: 'Fechas inválidas',
        text: 'La fecha de inicio no puede ser mayor a la fecha de fin',
        confirmButtonColor: '#f59e0b'
      });
      return false;
    }

    return true;
  }

  async exportar_excel(): Promise<void> {
    if (!this.hayDatos) {
      Swal.fire({
        icon: 'warning',
        title: 'Sin datos',
        text: 'No hay datos para exportar',
        confirmButtonColor: '#f59e0b'
      });
      return;
    }

    try {
      // Crear datos para el resumen con conversión segura a número
      const resumenData = [
        ['RESUMEN DEL REPORTE'],
        ['Período:', `${this.formatear_fecha(this.fecha_inicio)} - ${this.formatear_fecha(this.fecha_fin)}`],
        [''],
        ['Métrica', 'Valor'],
        ['Total de Ventas', this.convertir_a_numero(this.resumenSeguro.total_ventas)],
        ['Total Facturado', `$${this.convertir_a_numero(this.resumenSeguro.total_facturado).toFixed(2)}`],
        ['Promedio por Venta', `$${this.convertir_a_numero(this.resumenSeguro.promedio_venta).toFixed(2)}`],
        ['Productos Vendidos', this.convertir_a_numero(this.resumenSeguro.total_productos_vendidos)],
        [''],
        ['DETALLE DE VENTAS'],
        ['']
      ];

      // Crear datos para el detalle con conversiones seguras
      const ventasData = this.ventasSeguras.map(venta => [
        venta.nventa || '',
        this.formatear_fecha_hora(venta.fecha),
        venta.cliente || '',
        venta.email || '',
        venta.estado || 'Sin estado',
        this.convertir_a_numero(venta.total_productos),
        this.convertir_a_numero(venta.total_items),
        `$${this.convertir_a_numero(venta.subtotal).toFixed(2)}`,
        `$${this.convertir_a_numero(venta.envioprecio).toFixed(2)}`,
        `$${this.convertir_a_numero(venta.total).toFixed(2)}`
      ]);

      // Headers para el detalle
      const headers = [
        'N° Venta',
        'Fecha',
        'Cliente',
        'Email',
        'Estado',
        'Productos',
        'Items',
        'Subtotal',
        'Envío',
        'Total'
      ];

      // Combinar todo
      const finalData = [
        ...resumenData,
        headers,
        ...ventasData
      ];

      // Crear el workbook
      const XLSX = await import('xlsx');
      const ws = XLSX.utils.aoa_to_sheet(finalData);

      // Configurar anchos de columna
      const columnWidths = [
        { wch: 15 }, // N° Venta
        { wch: 20 }, // Fecha
        { wch: 25 }, // Cliente
        { wch: 30 }, // Email
        { wch: 12 }, // Estado
        { wch: 10 }, // Productos
        { wch: 8 },  // Items
        { wch: 12 }, // Subtotal
        { wch: 10 }, // Envío
        { wch: 12 }  // Total
      ];

      ws['!cols'] = columnWidths;

      // Crear el workbook
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Reporte Ventas');

      // Generar nombre del archivo
      const fecha_actual = new Date().toISOString().split('T')[0];
      const nombre_archivo = `reporte_ventas_${this.fecha_inicio}_${this.fecha_fin}_${fecha_actual}.xlsx`;

      // Descargar archivo
      XLSX.writeFile(wb, nombre_archivo);

      Swal.fire({
        icon: 'success',
        title: 'Reporte exportado',
        text: `Se ha descargado el archivo: ${nombre_archivo}`,
        confirmButtonColor: '#10b981',
        timer: 3000,
        timerProgressBar: true
      });

    } catch (error) {
      console.error('Error al exportar Excel:');
      Swal.fire({
        icon: 'error',
        title: 'Error al exportar',
        text: 'No se pudo generar el archivo Excel',
        confirmButtonColor: '#ef4444'
      });
    }
  }

  async generar_pdf(): Promise<void> {
    if (!this.hayDatos) {
      Swal.fire({
        icon: 'warning',
        title: 'Sin datos',
        text: 'No hay datos para generar PDF',
        confirmButtonColor: '#f59e0b'
      });
      return;
    }

    try {
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([
        import('jspdf'), import('jspdf-autotable')
      ]);
      const pdf = new jsPDF();
      const pageWidth = pdf.internal.pageSize.getWidth();

      // Título principal
      pdf.setFontSize(20);
      pdf.setFont('helvetica', 'bold');
      pdf.text('REPORTE DE VENTAS POR PERÍODO', pageWidth / 2, 20, { align: 'center' });

      // Período
      pdf.setFontSize(12);
      pdf.setFont('helvetica', 'normal');
      pdf.text(`Período: ${this.formatear_fecha(this.fecha_inicio)} - ${this.formatear_fecha(this.fecha_fin)}`, pageWidth / 2, 30, { align: 'center' });

      // Fecha de generación
      pdf.setFontSize(10);
      pdf.text(`Generado el: ${new Date().toLocaleDateString('es-ES')}`, pageWidth / 2, 38, { align: 'center' });

      // Resumen en cuadros con conversiones seguras
      const startY = 50;
      const boxWidth = 40;
      const boxHeight = 25;
      const spacing = 5;

      const metricas = [
        { label: 'Total Ventas', valor: this.convertir_a_numero(this.resumenSeguro.total_ventas).toString() },
        { label: 'Total Facturado', valor: `$${this.convertir_a_numero(this.resumenSeguro.total_facturado).toFixed(2)}` },
        { label: 'Promedio Venta', valor: `$${this.convertir_a_numero(this.resumenSeguro.promedio_venta).toFixed(2)}` },
        { label: 'Productos Vendidos', valor: this.convertir_a_numero(this.resumenSeguro.total_productos_vendidos).toString() }
      ];

      // Calcular posición inicial para centrar los cuadros
      const totalWidth = (boxWidth * metricas.length) + (spacing * (metricas.length - 1));
      const startX = (pageWidth - totalWidth) / 2;

      metricas.forEach((metrica, index) => {
        const x = startX + (index * (boxWidth + spacing));
        
        // Dibujar rectángulo
        pdf.setDrawColor(17, 153, 142);
        pdf.setFillColor(240, 253, 250);
        pdf.rect(x, startY, boxWidth, boxHeight, 'FD');
        
        // Valor
        pdf.setFontSize(14);
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(17, 153, 142);
        pdf.text(metrica.valor, x + boxWidth/2, startY + 10, { align: 'center' });
        
        // Label
        pdf.setFontSize(8);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(0, 0, 0);
        pdf.text(metrica.label, x + boxWidth/2, startY + 18, { align: 'center' });
      });

      // Tabla de detalle
      const tableStartY = startY + boxHeight + 20;
      
      const tableColumns = [
        { header: 'N° Venta', dataKey: 'nventa' },
        { header: 'Fecha', dataKey: 'fecha' },
        { header: 'Cliente', dataKey: 'cliente' },
        { header: 'Estado', dataKey: 'estado' },
        { header: 'Productos', dataKey: 'productos' },
        { header: 'Total', dataKey: 'total' }
      ];

      const tableRows = this.ventasSeguras.map(venta => ({
        nventa: venta.nventa || '',
        fecha: this.formatear_fecha(venta.fecha),
        cliente: venta.cliente || '',
        estado: venta.estado || 'Sin estado',
        productos: this.convertir_a_numero(venta.total_productos),
        total: `$${this.convertir_a_numero(venta.total).toFixed(2)}`
      }));

      // Generar tabla con autoTable
      autoTable(pdf, {
        startY: tableStartY,
        head: [tableColumns.map(col => col.header)],
        body: tableRows.map(row => tableColumns.map(col => row[col.dataKey as keyof typeof row])),
        theme: 'striped',
        headStyles: {
          fillColor: [17, 153, 142],
          textColor: [255, 255, 255],
          fontSize: 10,
          fontStyle: 'bold'
        },
        bodyStyles: {
          fontSize: 9,
          textColor: [0, 0, 0]
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252]
        },
        columnStyles: {
          0: { cellWidth: 25 },
          1: { cellWidth: 25 },
          2: { cellWidth: 50 },
          3: { cellWidth: 25 },
          4: { cellWidth: 20, halign: 'center' },
          5: { cellWidth: 25, halign: 'right' }
        },
        margin: { left: 14, right: 14 },
        didDrawPage: (data) => {
          // Footer
          const pageCount = pdf.getNumberOfPages();
          const currentPage = (pdf as any).internal.getCurrentPageInfo().pageNumber;
          
          pdf.setFontSize(8);
          pdf.setTextColor(128, 128, 128);
          pdf.text(`Página ${currentPage} de ${pageCount}`, pageWidth - 20, pdf.internal.pageSize.getHeight() - 10, { align: 'right' });
        }
      });

      // Generar nombre del archivo
      const fecha_actual = new Date().toISOString().split('T')[0];
      const nombre_archivo = `reporte_ventas_${this.fecha_inicio}_${this.fecha_fin}_${fecha_actual}.pdf`;

      // Descargar PDF
      pdf.save(nombre_archivo);

      Swal.fire({
        icon: 'success',
        title: 'PDF generado',
        text: `Se ha descargado el archivo: ${nombre_archivo}`,
        confirmButtonColor: '#10b981',
        timer: 3000,
        timerProgressBar: true
      });

    } catch (error) {
      console.error('Error al generar PDF:');
      Swal.fire({
        icon: 'error',
        title: 'Error al generar PDF',
        text: 'No se pudo generar el archivo PDF',
        confirmButtonColor: '#ef4444'
      });
    }
  }

  // MÉTODO NUEVO: Conversión segura a número
  convertir_a_numero(valor: any): number {
    if (valor === null || valor === undefined || valor === '') {
      return 0;
    }
    
    const numero = parseFloat(valor);
    return isNaN(numero) ? 0 : numero;
  }

  get_badge_estado(estado: string): string {
    switch (estado) {
      case 'Procesando': return 'badge-warning';
      case 'Confirmado': return 'badge-info';
      case 'Enviado': return 'badge-primary';
      case 'Entregado': return 'badge-success';
      case 'Cancelado': return 'badge-danger';
      default: return 'badge-secondary';
    }
  }

  // Métodos de utilidad
  formatear_fecha(fecha: string): string {
    if (!fecha) return '';
    return new Date(fecha).toLocaleDateString('es-ES');
  }

  formatear_fecha_hora(fecha: string): string {
    if (!fecha) return '';
    return new Date(fecha).toLocaleString('es-ES');
  }

  limpiar_filtros() {
    const hoy = new Date();
    const mesAnterior = new Date();
    mesAnterior.setMonth(hoy.getMonth() - 1);
    
    this.fecha_inicio = mesAnterior.toISOString().split('T')[0];
    this.fecha_fin = hoy.toISOString().split('T')[0];
    this.page = 1;
    
    this.generar_reporte();
  }

  // Getters para verificación segura
  get hayDatos(): boolean {
    return !!(this.reporte?.ventas && this.reporte.ventas.length > 0);
  }

  get ventasSeguras() {
    return this.reporte?.ventas || [];
  }

  get resumenSeguro() {
    return this.reporte?.resumen || {
      total_ventas: 0,
      total_facturado: 0,
      promedio_venta: 0,
      total_productos_vendidos: 0
    };
  }

  get totalPaginas(): number {
    return Math.ceil(this.ventasSeguras.length / this.pageSize);
  }

  cambiarPagina(pagina: number) {
    if (pagina >= 1 && pagina <= this.totalPaginas) {
      this.page = pagina;
    }
  }
}