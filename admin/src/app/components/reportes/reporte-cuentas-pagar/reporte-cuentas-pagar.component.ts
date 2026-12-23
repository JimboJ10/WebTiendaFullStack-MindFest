import { sessionMarker } from '../../../auth.interceptor';
import { Component, OnInit } from '@angular/core';
import { ReportesService } from '../../../services/reportes.service';
import { Router } from '@angular/router';
import { CuentaPorPagar, ResumenCuentasPagar, ReporteCuentasPagar } from '../../../models/reportes.model';

declare let iziToast: any;

@Component({
  standalone: false,
  selector: 'app-reporte-cuentas-pagar',
  templateUrl: './reporte-cuentas-pagar.component.html',
  styleUrls: ['./reporte-cuentas-pagar.component.css']
})
export class ReporteCuentasPagarComponent implements OnInit {

  public token: string = '';
  public load_data: boolean = true;
  public ordenes: CuentaPorPagar[] = [];
  public ordenes_filtradas: CuentaPorPagar[] = [];
  public resumen: ResumenCuentasPagar = {
    total_ordenes: 0,
    total_por_pagar: 0,
    antiguedad_0_30: 0,
    antiguedad_31_60: 0,
    antiguedad_61_90: 0,
    antiguedad_mas_90: 0
  };

  // Filtros
  public fecha_corte: string = '';
  public filtro_estado: string = 'todos';
  public filtro_proveedor: string = 'todos';
  public filtro_busqueda: string = '';

  // Paginación
  public page: number = 1;
  public pageSize: number = 10;

  // Estados únicos para filtros
  public estados: string[] = [];
  public proveedores: string[] = [];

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

    this._reportesService.reporte_cuentas_por_pagar(this.fecha_corte, this.token).subscribe(
      (response: ReporteCuentasPagar) => {

        
        this.ordenes = response.ordenes;
        this.resumen = response.resumen;
        this.ordenes_filtradas = [...this.ordenes];
        
        // Extraer valores únicos para filtros
        this.extraer_valores_unicos();
        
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
          message: 'Error al cargar el reporte de cuentas por pagar',
          position: 'topRight'
        });
      }
    );
  }

  extraer_valores_unicos(): void {
    this.estados = [...new Set(this.ordenes.map(o => o.estado))].sort();
    this.proveedores = [...new Set(this.ordenes.map(o => o.proveedor))].sort();
  }

  aplicar_filtros(): void {
    let ordenes_temp = [...this.ordenes];

    // Filtro por estado
    if (this.filtro_estado !== 'todos') {
      ordenes_temp = ordenes_temp.filter(o => o.estado === this.filtro_estado);
    }

    // Filtro por proveedor
    if (this.filtro_proveedor !== 'todos') {
      ordenes_temp = ordenes_temp.filter(o => o.proveedor === this.filtro_proveedor);
    }

    // Filtro de búsqueda
    if (this.filtro_busqueda.trim()) {
      const busqueda = this.filtro_busqueda.toLowerCase().trim();
      ordenes_temp = ordenes_temp.filter(o => 
        o.numero_orden.toLowerCase().includes(busqueda) ||
        o.proveedor.toLowerCase().includes(busqueda) ||
        o.email.toLowerCase().includes(busqueda)
      );
    }

    this.ordenes_filtradas = ordenes_temp;
    this.page = 1; // Reiniciar paginación
  }

  limpiar_filtros(): void {
    this.filtro_estado = 'todos';
    this.filtro_proveedor = 'todos';
    this.filtro_busqueda = '';
    this.aplicar_filtros();
  }

  // ================= EXPORTACIONES =================

  async exportar_excel(): Promise<void> {
    if (this.ordenes_filtradas.length === 0) {
      iziToast.warning({
        title: 'Sin datos',
        message: 'No hay órdenes para exportar',
        position: 'topRight'
      });
      return;
    }

    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      
      // ================= HOJA DE RESUMEN =================
      const resumenData = [
        ['REPORTE DE CUENTAS POR PAGAR'],
        [''],
        ['Fecha de Corte:', this.formatear_fecha_simple(this.fecha_corte)],
        ['Fecha de Generación:', this.obtener_fecha_hora_ecuador()],
        [''],
        ['RESUMEN EJECUTIVO'],
        ['Total de Órdenes', this.resumen.total_ordenes],
        ['Total por Pagar (USD)', this.resumen.total_por_pagar],
        [''],
        ['ANÁLISIS POR ANTIGÜEDAD'],
        ['Concepto', 'Monto (USD)', 'Porcentaje'],
        ['0-30 días', this.resumen.antiguedad_0_30, `${this.calcular_porcentaje_antiguedad(this.resumen.antiguedad_0_30).toFixed(1)}%`],
        ['31-60 días', this.resumen.antiguedad_31_60, `${this.calcular_porcentaje_antiguedad(this.resumen.antiguedad_31_60).toFixed(1)}%`],
        ['61-90 días', this.resumen.antiguedad_61_90, `${this.calcular_porcentaje_antiguedad(this.resumen.antiguedad_61_90).toFixed(1)}%`],
        ['+90 días', this.resumen.antiguedad_mas_90, `${this.calcular_porcentaje_antiguedad(this.resumen.antiguedad_mas_90).toFixed(1)}%`]
      ];

      const wsResumen = XLSX.utils.aoa_to_sheet(resumenData);
      
      // Configurar anchos de columna
      wsResumen['!cols'] = [
        { width: 30 }, // Concepto
        { width: 25 }, // Valor
        { width: 15 }  // Porcentaje
      ];

      XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen');

      // ================= HOJA DE DETALLE DE ÓRDENES =================
      
      // Crear encabezado para la hoja
      const detalleData = [
        ['DETALLE DE ÓRDENES POR PAGAR'],
        [''],
        ['Filtros Aplicados:'],
        [`- Estado: ${this.filtro_estado === 'todos' ? 'Todos' : this.filtro_estado}`],
        [`- Proveedor: ${this.filtro_proveedor === 'todos' ? 'Todos' : this.filtro_proveedor}`],
        [`- Búsqueda: ${this.filtro_busqueda || 'Sin filtro'}`],
        [`- Total órdenes mostradas: ${this.ordenes_filtradas.length}`],
        [''],
        // Encabezados de la tabla
        [
          'ID Orden', 'Número Orden', 'Fecha Orden', 'Proveedor', 
          'Email', 'Total Orden (USD)', 'Saldo Pendiente (USD)', 
          'Estado', 'Días desde Orden', 'Rango Antigüedad', 'Teléfono'
        ]
      ];

      // Agregar los datos de las órdenes - CONVERTIR NÚMEROS A STRINGS
      this.ordenes_filtradas.forEach(orden => {
        detalleData.push([
          orden.ordencompraid.toString(), // Convertir a string
          orden.numero_orden,
          this.formatear_fecha(orden.fecha_orden),
          orden.proveedor,
          orden.email,
          orden.total_orden.toString(), // Convertir a string
          orden.saldo_pendiente.toString(), // Convertir a string
          orden.estado,
          orden.dias_desde_orden.toString(), // Convertir a string
          orden.rango_antiguedad,
          this.obtener_telefono_seguro(orden)
        ]);
      });

      const wsDetalle = XLSX.utils.aoa_to_sheet(detalleData);

      // Configurar anchos de columna
      wsDetalle['!cols'] = [
        { width: 12 }, // ID Orden
        { width: 25 }, // Número Orden
        { width: 15 }, // Fecha Orden
        { width: 35 }, // Proveedor
        { width: 40 }, // Email
        { width: 18 }, // Total Orden
        { width: 20 }, // Saldo Pendiente
        { width: 20 }, // Estado
        { width: 15 }, // Días desde Orden
        { width: 18 }, // Rango Antigüedad
        { width: 15 }  // Teléfono
      ];

      // Aplicar estilos al título
      if (wsDetalle['A1']) {
        wsDetalle['A1'].s = {
          font: { bold: true, sz: 16, color: { rgb: 'FFFFFF' } },
          fill: { fgColor: { rgb: 'DC3545' } },
          alignment: { horizontal: 'center' }
        };
      }

      // Aplicar estilos a los encabezados de la tabla (fila 9)
      const headerRow = 9;
      const headers = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'];
      headers.forEach(col => {
        const cellAddress = `${col}${headerRow}`;
        if (wsDetalle[cellAddress]) {
          wsDetalle[cellAddress].s = {
            font: { bold: true, color: { rgb: 'FFFFFF' } },
            fill: { fgColor: { rgb: '6C757D' } },
            alignment: { horizontal: 'center' },
            border: {
              top: { style: 'thin' },
              bottom: { style: 'thin' },
              left: { style: 'thin' },
              right: { style: 'thin' }
            }
          };
        }
      });

      // Aplicar formato de moneda a las columnas F (Total) y G (Saldo)
      const startDataRow = 10;
      const endDataRow = detalleData.length;
      
      for (let row = startDataRow; row <= endDataRow; row++) {
        // Columna F (Total Orden)
        if (wsDetalle[`F${row}`]) {
          wsDetalle[`F${row}`].z = '"$"#,##0.00';
          wsDetalle[`F${row}`].s = {
            alignment: { horizontal: 'right' }
          };
        }
        
        // Columna G (Saldo Pendiente)
        if (wsDetalle[`G${row}`]) {
          wsDetalle[`G${row}`].z = '"$"#,##0.00';
          wsDetalle[`G${row}`].s = {
            alignment: { horizontal: 'right' },
            font: { color: { rgb: 'DC3545' } } // Rojo para saldo pendiente
          };
        }
      }

      // Aplicar bordes a toda la tabla
      for (let row = headerRow; row <= endDataRow; row++) {
        headers.forEach(col => {
          const cellAddress = `${col}${row}`;
          if (wsDetalle[cellAddress]) {
            if (!wsDetalle[cellAddress].s) {
              wsDetalle[cellAddress].s = {};
            }
            wsDetalle[cellAddress].s.border = {
              top: { style: 'thin', color: { rgb: '000000' } },
              bottom: { style: 'thin', color: { rgb: '000000' } },
              left: { style: 'thin', color: { rgb: '000000' } },
              right: { style: 'thin', color: { rgb: '000000' } }
            };
          }
        });
      }

      XLSX.utils.book_append_sheet(wb, wsDetalle, 'Detalle de Órdenes');

      // ================= HOJA DE ANÁLISIS POR ESTADO =================
      const estadosAnalisis = this.calcular_distribucion_estados();
      const estadosData = [
        ['ANÁLISIS POR ESTADO DE ÓRDENES'],
        [''],
        [`Fecha de análisis: ${this.obtener_fecha_hora_ecuador()}`],
        [`Total de órdenes analizadas: ${this.ordenes_filtradas.length}`],
        [`Monto total por pagar: ${this.formatear_moneda(this.resumen.total_por_pagar)}`],
        [''],
        ['Estado', 'Cantidad de Órdenes', 'Monto Total (USD)', 'Porcentaje del Total'],
        ...estadosAnalisis.map(item => [
          item.estado,
          item.cantidad.toString(), // Convertir a string
          item.monto_numerico.toString(), // Convertir a string
          `${item.porcentaje.toFixed(1)}%`
        ])
      ];

      const wsEstados = XLSX.utils.aoa_to_sheet(estadosData);
      
      // Configurar anchos de columna
      wsEstados['!cols'] = [
        { width: 30 }, // Estado
        { width: 20 }, // Cantidad
        { width: 20 }, // Monto
        { width: 20 }  // Porcentaje
      ];

      // Aplicar estilos al título
      if (wsEstados['A1']) {
        wsEstados['A1'].s = {
          font: { bold: true, sz: 16, color: { rgb: 'FFFFFF' } },
          fill: { fgColor: { rgb: '17A2B8' } },
          alignment: { horizontal: 'center' }
        };
      }

      // Aplicar estilos a los encabezados de la tabla (fila 7)
      const estadosHeaderRow = 7;
      const estadosHeaders = ['A', 'B', 'C', 'D'];
      estadosHeaders.forEach(col => {
        const cellAddress = `${col}${estadosHeaderRow}`;
        if (wsEstados[cellAddress]) {
          wsEstados[cellAddress].s = {
            font: { bold: true, color: { rgb: 'FFFFFF' } },
            fill: { fgColor: { rgb: '28A745' } },
            alignment: { horizontal: 'center' },
            border: {
              top: { style: 'thin' },
              bottom: { style: 'thin' },
              left: { style: 'thin' },
              right: { style: 'thin' }
            }
          };
        }
      });

      // Aplicar formato de moneda a la columna C (Monto)
      const estadosStartRow = 8;
      const estadosEndRow = estadosData.length;
      
      for (let row = estadosStartRow; row <= estadosEndRow; row++) {
        // Columna C (Monto)
        if (wsEstados[`C${row}`]) {
          wsEstados[`C${row}`].z = '"$"#,##0.00';
          wsEstados[`C${row}`].s = {
            alignment: { horizontal: 'right' }
          };
        }
        
        // Columna B (Cantidad)
        if (wsEstados[`B${row}`]) {
          wsEstados[`B${row}`].s = {
            alignment: { horizontal: 'center' }
          };
        }
        
        // Columna D (Porcentaje)
        if (wsEstados[`D${row}`]) {
          wsEstados[`D${row}`].s = {
            alignment: { horizontal: 'center' }
          };
        }
      }

      XLSX.utils.book_append_sheet(wb, wsEstados, 'Análisis por Estado');

      // ================= GENERAR ARCHIVO =================
      const fileName = `Cuentas_Por_Pagar_${new Date().toISOString().split('T')[0]}.xlsx`;
      XLSX.writeFile(wb, fileName);

      iziToast.success({
        title: '¡Excel Generado!',
        message: `Archivo descargado: ${fileName}`,
        position: 'topRight'
      });

    } catch (error) {
      console.error('Error al generar Excel:');
      iziToast.error({
        title: 'Error',
        message: 'Error al generar el archivo Excel',
        position: 'topRight'
      });
    }
  }

  calcular_distribucion_estados(): any[] {
    const distribucion = new Map();
    
    this.ordenes_filtradas.forEach(orden => {
      const estado = orden.estado;
      if (distribucion.has(estado)) {
        const actual = distribucion.get(estado);
        distribucion.set(estado, {
          cantidad: actual.cantidad + 1,
          monto: actual.monto + orden.saldo_pendiente
        });
      } else {
        distribucion.set(estado, {
          cantidad: 1,
          monto: orden.saldo_pendiente
        });
      }
    });

    const total = this.resumen.total_por_pagar;
    return Array.from(distribucion.entries()).map(([estado, data]) => ({
      estado,
      cantidad: data.cantidad,
      monto: this.formatear_moneda(data.monto),
      monto_numerico: data.monto, // Para Excel
      porcentaje: total > 0 ? (data.monto / total) * 100 : 0
    }));
  }

  async generar_pdf(): Promise<void> {
    if (this.ordenes_filtradas.length === 0) {
      iziToast.warning({
        title: 'Sin datos',
        message: 'No hay órdenes para generar PDF',
        position: 'topRight'
      });
      return;
    }

    try {
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([
        import('jspdf'), import('jspdf-autotable')
      ]);
      const doc = new jsPDF('l', 'mm', 'a4');
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      let yPosition = 20;

      // Encabezado
      doc.setFillColor(220, 53, 69);
      doc.rect(15, 10, pageWidth - 30, 25, 'F');
      
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(255, 255, 255);
      doc.text('REPORTE DE CUENTAS POR PAGAR', pageWidth / 2, 25, { align: 'center' });
      
      yPosition = 45;

      // Información del reporte con fecha/hora Ecuador corregida
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(0, 0, 0);
      doc.text(`Fecha de Corte: ${this.formatear_fecha_simple(this.fecha_corte)}`, 20, yPosition);
      doc.text(`Generado: ${this.obtener_fecha_hora_ecuador()}`, pageWidth - 100, yPosition);
      yPosition += 15;

      // Resumen ejecutivo
      const resumenTableData = [
        ['Total de Órdenes', this.resumen.total_ordenes.toString()],
        ['Total por Pagar', this.formatear_moneda(this.resumen.total_por_pagar)],
        ['0-30 días', this.formatear_moneda(this.resumen.antiguedad_0_30)],
        ['31-60 días', this.formatear_moneda(this.resumen.antiguedad_31_60)],
        ['61-90 días', this.formatear_moneda(this.resumen.antiguedad_61_90)],
        ['+90 días', this.formatear_moneda(this.resumen.antiguedad_mas_90)]
      ];

      autoTable(doc, {
        startY: yPosition,
        head: [['Concepto', 'Valor']],
        body: resumenTableData,
        theme: 'grid',
        headStyles: { 
          fillColor: [220, 53, 69],
          textColor: [255, 255, 255],
          fontSize: 11,
          fontStyle: 'bold'
        },
        bodyStyles: { fontSize: 10 },
        margin: { left: 20 }
      });

      yPosition = (doc as any).lastAutoTable.finalY + 15;

      // Nueva página para detalle
      doc.addPage();
      yPosition = 20;

      doc.setFontSize(16);
      doc.setFont('helvetica', 'bold');
      doc.text('DETALLE DE ÓRDENES POR PAGAR', 20, yPosition);
      yPosition += 15;

      // Tabla principal
      const tableHeaders = ['Número Orden', 'Proveedor', 'Fecha', 'Total', 'Saldo', 'Estado', 'Días'];
      const tableData = this.ordenes_filtradas.map(orden => [
        orden.numero_orden,
        orden.proveedor.length > 25 ? orden.proveedor.substring(0, 25) + '...' : orden.proveedor,
        this.formatear_fecha_corta(orden.fecha_orden),
        this.formatear_moneda_corta(orden.total_orden),
        this.formatear_moneda_corta(orden.saldo_pendiente),
        orden.estado,
        orden.dias_desde_orden.toString()
      ]);

      autoTable(doc, {
        startY: yPosition,
        head: [tableHeaders],
        body: tableData,
        theme: 'striped',
        headStyles: { 
          fillColor: [220, 53, 69],
          textColor: [255, 255, 255],
          fontSize: 9,
          fontStyle: 'bold'
        },
        bodyStyles: { fontSize: 8, cellPadding: 3 },
        columnStyles: {
          0: { cellWidth: 40 },
          1: { cellWidth: 40 },
          2: { cellWidth: 25 },
          3: { cellWidth: 25, halign: 'right' },
          4: { cellWidth: 25, halign: 'right' },
          5: { cellWidth: 25 },
          6: { cellWidth: 20, halign: 'center' }
        },
        margin: { left: 20, right: 20 },
        didDrawPage: (data) => {
          doc.setFontSize(8);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(128, 128, 128);
          const pageNumber = doc.getCurrentPageInfo().pageNumber;
          doc.text(
            `Página ${pageNumber} - Reporte generado el ${this.obtener_fecha_hora_ecuador()}`, 
            pageWidth / 2, 
            pageHeight - 10, 
            { align: 'center' }
          );
        }
      });

      const fileName = `Cuentas_Por_Pagar_${new Date().toISOString().split('T')[0]}.pdf`;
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

  obtener_fecha_hora_ecuador(): string {
    // Crear fecha actual en Ecuador (UTC-5)
    const ahora = new Date();
    
    // Calcular la hora en Ecuador restando 5 horas a UTC
    const horaUTC = ahora.getTime() + (ahora.getTimezoneOffset() * 60000);
    const horaEcuador = new Date(horaUTC + (-5 * 3600000)); // UTC-5
    
    const dia = horaEcuador.getDate().toString().padStart(2, '0');
    const mes = (horaEcuador.getMonth() + 1).toString().padStart(2, '0');
    const año = horaEcuador.getFullYear();
    const horas = horaEcuador.getHours().toString().padStart(2, '0');
    const minutos = horaEcuador.getMinutes().toString().padStart(2, '0');
    const segundos = horaEcuador.getSeconds().toString().padStart(2, '0');
    
    return `${dia}/${mes}/${año} ${horas}:${minutos}:${segundos}`;
  }

  formatear_fecha_simple(fecha: string): string {
    if (!fecha) return 'N/A';
    return new Date(fecha).toLocaleDateString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  }

  formatear_fecha_corta(fecha: string): string {
    if (!fecha) return 'N/A';
    return new Date(fecha).toLocaleDateString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit'
    });
  }

  formatear_moneda_corta(cantidad: number): string {
    return new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0
    }).format(cantidad || 0);
  }

  // ================= MÉTODOS ORIGINALES =================

  formatear_fecha(fecha: string): string {
    return new Date(fecha).toLocaleDateString('es-ES', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  }

  formatear_moneda(valor: number): string {
    return new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: 'USD'
    }).format(valor || 0);
  }

  get_badge_estado(estado: string): string {
    switch (estado) {
      case 'Recibida Completa': return 'badge-success';
      case 'Parcialmente Recibida': return 'badge-warning';
      case 'Confirmada': return 'badge-info';
      case 'Pendiente': return 'badge-secondary';
      case 'Cancelada': return 'badge-danger';
      default: return 'badge-light';
    }
  }

  get_badge_antiguedad(rango: string): string {
    switch (rango) {
      case '0-30 días': return 'badge-success';
      case '31-60 días': return 'badge-warning';
      case '61-90 días': return 'badge-danger';
      case 'Más de 90 días': return 'badge-dark';
      default: return 'badge-light';
    }
  }

  get_color_urgencia(dias: number): string {
    if (dias <= 30) return 'text-success';
    if (dias <= 60) return 'text-warning';
    return 'text-danger';
  }

  calcular_porcentaje_antiguedad(valor: number): number {
    if (this.resumen.total_por_pagar === 0) return 0;
    return (valor / this.resumen.total_por_pagar) * 100;
  }

  obtener_telefono_seguro(orden: CuentaPorPagar): string {
    return orden.telefono || 'No disponible';
  }

  regresar(): void {
    this._router.navigate(['/panel/reportes']);
  }

  ver_orden(ordenId: number): void {
    // CORRECCIÓN: Convertir el número a string para la navegación
    this._router.navigate(['/panel/ordenes-compra', ordenId.toString()]);
  }
}