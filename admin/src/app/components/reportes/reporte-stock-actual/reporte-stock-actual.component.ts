import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ReportesService } from '../../../services/reportes.service';
import * as XLSX from 'xlsx';
import { jsPDF} from  'jspdf';

declare var iziToast: any;

@Component({
  selector: 'app-reporte-stock-actual',
  templateUrl: './reporte-stock-actual.component.html',
  styleUrls: ['./reporte-stock-actual.component.css']
})
export class ReporteStockActualComponent implements OnInit {

  // =============== VARIABLES DE DATOS ===============
  public productos: Array<any> = [];
  public categorias: Array<any> = [];
  public resumen: any = {};
  public productos_por_estado: Array<any> = [];
  public productos_criticos: Array<any> = [];
  
  // =============== VARIABLES DE ESTADO ===============
  public load_data = true;
  public token: any;
  
  // =============== FILTROS ===============
  public filtros = {
    categoria: '',
    estado_stock: 'todos',
    limite: '100'
  };
  
  // =============== PAGINACIÓN ===============
  public page = 1;
  public pageSize = 15;
  public Math:any = Math;

  constructor(
    private _router: Router,
    private _reportesService: ReportesService,
  ) {
    this.token = localStorage.getItem('token') || '';
    if (!this.token) {
      this._router.navigate(['/login']);
    }
  }

  ngOnInit(): void {
    this.init_data();
  }

  // =============== INICIALIZACIÓN ===============
  init_data() {
    this.cargar_categorias();
    this.generar_reporte();
  }

  cargar_categorias() {
    this._reportesService.obtener_categorias(this.token).subscribe(
      response => {
        console.log('Respuesta categorías:', response);
        if (response && response.data) {
          this.categorias = response.data.map((cat: any) => ({
            categoriaid: cat.categoriaid,
            nombrecategoria: cat.nombrecategoria,
            total_productos: cat.total_productos || 0
          }));
          console.log('Categorías cargadas:', this.categorias);
        } else if (Array.isArray(response)) {
          // En caso de que la respuesta sea directamente un array
          this.categorias = response.map((cat: any) => ({
            categoriaid: cat.categoriaid,
            nombrecategoria: cat.nombrecategoria,
            total_productos: cat.total_productos || 0
          }));
        }
      },
      error => {
        console.log('Error al cargar categorías:', error);
        this.mostrar_notificacion_error('Error al cargar las categorías');
      }
    );
  }

  // =============== GENERACIÓN DEL REPORTE ===============
  generar_reporte() {
  this.load_data = true;
  
  const data = {
    categoria: this.filtros.categoria || null,
    estado_stock: this.filtros.estado_stock === 'todos' ? null : this.filtros.estado_stock,
    limite: parseInt(this.filtros.limite)
  };

  this._reportesService.reporte_stock_actual(data, this.token).subscribe(
    response => {
      console.log('=== RESPUESTA COMPLETA ===');
      console.log(response);
      
      if (response.data) {
        this.productos = response.data.productos || [];
        this.resumen = response.data.resumen || {};
        this.productos_por_estado = response.data.productos_por_estado || [];
        this.productos_criticos = response.data.productos_criticos || [];
        
        console.log('=== PRODUCTOS POR ESTADO ===');
        console.log('Array completo:', this.productos_por_estado);
        console.log('Primer elemento:', this.productos_por_estado[0]);
        
        // Verificar cada elemento
        this.productos_por_estado.forEach((item, index) => {
          console.log(`Elemento ${index}:`, {
            estado: item.estado || item.estado_stock,
            cantidad: item.cantidad,
            porcentaje: item.porcentaje,
            objeto_completo: item
          });
        });
        
        this.page = 1;
        
        if (this.productos.length > 0) {
          this.mostrar_notificacion_exito('Reporte generado correctamente');
        } else {
          this.mostrar_notificacion_info('No se encontraron productos con los filtros aplicados');
        }
      } else {
        this.mostrar_notificacion_error('No se pudieron obtener los datos del reporte');
      }
      
      this.load_data = false;
    },
    error => {
      console.log('Error en el reporte:', error);
      this.mostrar_notificacion_error('Error al generar el reporte de stock');
      this.load_data = false;
    }
  );
}

  // =============== GETTERS SEGUROS ===============
  get productosSeguras() {
    return Array.isArray(this.productos) ? this.productos : [];
  }

  get resumenSeguro() {
    return {
      total_productos: this.resumen?.total_productos || 0,
      total_unidades: this.resumen?.total_unidades || 0,
      valor_total_inventario: this.resumen?.valor_total_inventario || 0,
      productos_sin_stock: this.resumen?.productos_sin_stock || 0,
      productos_stock_bajo: this.resumen?.productos_stock_bajo || 0
    };
  }

  get hayDatos(): boolean {
    return this.productosSeguras.length > 0;
  }

  get totalPaginas(): number {
    return Math.ceil(this.productosSeguras.length / this.pageSize);
  }

  get productos_criticos_total(): number {
    return this.productos_criticos?.length || 0;
  }

  // =============== MÉTODOS DE FORMATO ===============
  formatear_numero(valor: any): string {
    const numero = this.convertir_a_numero(valor);
    return numero.toLocaleString('es-ES');
  }

  formatear_moneda(valor: any): string {
    const numero = this.convertir_a_numero(valor);
    return `$${numero.toLocaleString('es-ES', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  }

  convertir_a_numero(valor: any): number {
    if (typeof valor === 'number') return valor;
    if (typeof valor === 'string') {
      const numero = parseFloat(valor.replace(/[^\d.-]/g, ''));
      return isNaN(numero) ? 0 : numero;
    }
    return 0;
  }

  truncar_texto(texto: string, limite: number): string {
    if (!texto) return '';
    return texto.length > limite ? texto.substring(0, limite) + '...' : texto;
  }

  // =============== MÉTODOS DE STOCK ===============
  get_color_progreso_stock(stock: number): string {
    if (stock === 0) return 'danger';
    if (stock <= 5) return 'warning';
    if (stock <= 20) return 'info';
    return 'success';
  }

  get_color_progreso_stock_texto(stock: number): string {
    if (stock === 0) return 'danger';
    if (stock <= 5) return 'warning';
    if (stock <= 20) return 'info';
    return 'success';
  }

  get_color_stock_por_estado(estado: string): string {
    switch (estado?.toLowerCase()) {
      case 'sin stock':
        return 'danger';
      case 'stock bajo':
        return 'warning';
      case 'stock medio':
        return 'info';
      case 'stock alto':
        return 'success';
      default:
        return 'secondary';
    }
  }
  
  get_icono_stock_por_estado(estado: string): string {
    switch (estado?.toLowerCase()) {
      case 'sin stock':
        return 'fa-times-circle';
      case 'stock bajo':
        return 'fa-exclamation-triangle';
      case 'stock medio':
        return 'fa-info-circle';
      case 'stock alto':
        return 'fa-check-circle';
      default:
        return 'fa-circle';
    }
  }

  get_badge_stock(estado_stock: string): string {
    switch (estado_stock?.toLowerCase()) {
      case 'sin stock':
        return 'badge-danger';
      case 'stock bajo':
        return 'badge-warning';
      case 'stock medio':
        return 'badge-info';
      case 'stock alto':
        return 'badge-success';
      default:
        return 'badge-secondary';
    }
  }

  get_icono_stock(estado_stock: string): string {
    switch (estado_stock?.toLowerCase()) {
      case 'sin stock':
        return 'fa-times-circle';
      case 'stock bajo':
        return 'fa-exclamation-triangle';
      case 'stock medio':
        return 'fa-info-circle';
      case 'stock alto':
        return 'fa-check-circle';
      default:
        return 'fa-circle';
    }
  }

  obtener_total_proveedores(producto: any): number {
    return producto?.total_proveedores || 0;
  }

  obtener_cantidad_inventario(producto: any): number {
    return producto?.cantidad_inventario || 0;
  }

  // =============== PAGINACIÓN ===============
  cambiarPagina(nuevaPagina: number) {
    if (nuevaPagina >= 1 && nuevaPagina <= this.totalPaginas) {
      this.page = nuevaPagina;
    }
  }

  obtenerPaginasVisibles(): (number | string)[] {
    const total = this.totalPaginas;
    const actual = this.page;
    const paginas: (number | string)[] = [];

    if (total <= 7) {
      for (let i = 1; i <= total; i++) {
        paginas.push(i);
      }
    } else {
      paginas.push(1);
      
      if (actual > 4) {
        paginas.push('...');
      }
      
      const inicio = Math.max(2, actual - 1);
      const fin = Math.min(total - 1, actual + 1);
      
      for (let i = inicio; i <= fin; i++) {
        paginas.push(i);
      }
      
      if (actual < total - 3) {
        paginas.push('...');
      }
      
      paginas.push(total);
    }

    return paginas;
  }

  // =============== FILTROS ===============
  limpiar_filtros() {
    this.filtros = {
      categoria: '',
      estado_stock: 'todos',
      limite: '100'
    };
    this.page = 1;
    this.generar_reporte();
  }

  // =============== EXPORTACIÓN EXCEL ===============
  exportar_excel() {
    if (!this.hayDatos) {
      this.mostrar_notificacion_warning('No hay datos para exportar');
      return;
    }

    try {
      // Preparar datos del resumen
      const resumenData = [
        ['REPORTE DE STOCK ACTUAL'],
        ['Generado el:', new Date().toLocaleDateString('es-ES')],
        [''],
        ['RESUMEN GENERAL'],
        ['Total de Productos:', this.formatear_numero(this.resumenSeguro.total_productos)],
        ['Total de Unidades:', this.formatear_numero(this.resumenSeguro.total_unidades)],
        ['Valor Total del Inventario:', this.formatear_moneda(this.resumenSeguro.valor_total_inventario)],
        ['Productos Sin Stock:', this.formatear_numero(this.resumenSeguro.productos_sin_stock)],
        ['Productos con Stock Bajo:', this.formatear_numero(this.resumenSeguro.productos_stock_bajo)],
        [''],
        ['DETALLE DE PRODUCTOS']
      ];

      // Preparar headers de la tabla
      const headers = [
        'ID Producto',
        'Nombre del Producto',
        'Categoría',
        'Stock Actual',
        'Precio Unitario',
        'Valor en Inventario',
        'Número de Ventas',
        'Total Proveedores',
        'Cantidad en Inventario',
        'Estado del Stock'
      ];

      // Preparar datos de productos
      const productosData = this.productosSeguras.map(producto => [
        producto.productoid || '',
        producto.titulo || '',
        producto.categoria || '',
        this.formatear_numero(producto.stock),
        this.formatear_moneda(producto.precio),
        this.formatear_moneda(producto.valor_inventario),
        this.formatear_numero(producto.nventas),
        this.obtener_total_proveedores(producto),
        this.formatear_numero(this.obtener_cantidad_inventario(producto)),
        producto.estado_stock || ''
      ]);

      // Combinar todos los datos
      const excelData = [
        ...resumenData,
        headers,
        ...productosData
      ];

      // Crear worksheet
      const ws = XLSX.utils.aoa_to_sheet(excelData);

      // Configurar anchos de columnas
      const columnWidths = [
        { wch: 12 }, // ID Producto
        { wch: 35 }, // Nombre del Producto
        { wch: 20 }, // Categoría
        { wch: 15 }, // Stock Actual
        { wch: 18 }, // Precio Unitario
        { wch: 20 }, // Valor en Inventario
        { wch: 15 }, // Número de Ventas
        { wch: 18 }, // Total Proveedores
        { wch: 20 }, // Cantidad en Inventario
        { wch: 18 }  // Estado del Stock
      ];
      ws['!cols'] = columnWidths;

      // Aplicar estilos a las celdas del título
      if (ws['A1']) {
        ws['A1'].s = {
          font: { bold: true, sz: 16 },
          alignment: { horizontal: 'center' }
        };
      }

      // Crear workbook
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Reporte Stock Actual');

      // Generar nombre del archivo
      const fecha = new Date().toISOString().split('T')[0];
      const nombreArchivo = `reporte_stock_actual_${fecha}.xlsx`;

      // Descargar archivo
      XLSX.writeFile(wb, nombreArchivo);
      
      this.mostrar_notificacion_exito('Archivo Excel generado exitosamente');

    } catch (error) {
      console.error('Error al generar Excel:', error);
      this.mostrar_notificacion_error('Error al generar el archivo Excel');
    }
  }

  // =============== EXPORTACIÓN PDF ===============
  generar_pdf() {
  if (!this.hayDatos) {
    this.mostrar_notificacion_warning('No hay datos para exportar');
    return;
  }

  try {
    const pdf = new jsPDF('p', 'mm', 'a4');
    let yPosition = 20;
    const pageHeight = pdf.internal.pageSize.height;
    const pageWidth = pdf.internal.pageSize.width;
    const margin = 15; // Reducir margen para más espacio

    // Función para agregar nueva página si es necesario
    const checkNewPage = (requiredSpace: number) => {
      if (yPosition + requiredSpace > pageHeight - margin) {
        pdf.addPage();
        yPosition = 20;
        return true;
      }
      return false;
    };

    // Título principal
    pdf.setFontSize(18);
    pdf.setFont('helvetica', 'bold');
    pdf.text('REPORTE DE STOCK ACTUAL', pageWidth / 2, yPosition, { align: 'center' });
    yPosition += 15;

    // Fecha y hora
    pdf.setFontSize(10);
    pdf.setFont('helvetica', 'normal');
    const fechaHora = new Date().toLocaleString('es-ES');
    pdf.text(`Generado el: ${fechaHora}`, pageWidth / 2, yPosition, { align: 'center' });
    yPosition += 20;

    // Resumen general
    pdf.setFontSize(12);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(0, 0, 0);
    pdf.text('RESUMEN GENERAL', margin, yPosition);
    yPosition += 10;

    pdf.setFontSize(10);
    pdf.setFont('helvetica', 'normal');
    
    const resumenItems = [
      `Total de Productos: ${this.formatear_numero(this.resumenSeguro.total_productos)}`,
      `Total de Unidades: ${this.formatear_numero(this.resumenSeguro.total_unidades)}`,
      `Valor Total del Inventario: ${this.formatear_moneda(this.resumenSeguro.valor_total_inventario)}`,
      `Productos Sin Stock: ${this.formatear_numero(this.resumenSeguro.productos_sin_stock)}`,
      `Productos con Stock Bajo: ${this.formatear_numero(this.resumenSeguro.productos_stock_bajo)}`
    ];

    resumenItems.forEach(item => {
      checkNewPage(8);
      pdf.text(item, margin, yPosition);
      yPosition += 6;
    });

    yPosition += 10;

    // Análisis por estado de stock
    if (this.productos_por_estado && this.productos_por_estado.length > 0) {
      checkNewPage(40);
      
      pdf.setFontSize(12);
      pdf.setFont('helvetica', 'bold');
      pdf.text('DISTRIBUCIÓN POR ESTADO DE STOCK', margin, yPosition);
      yPosition += 10;

      pdf.setFontSize(9);
      pdf.setFont('helvetica', 'normal');

      this.productos_por_estado.forEach(item => {
        checkNewPage(8);
        const estado = item.estado_stock || item.estado || 'Sin clasificar';
        const cantidad = this.convertir_a_numero(item.cantidad);
        const porcentaje = this.convertir_a_numero(item.porcentaje);
        const texto = `${estado}: ${cantidad} productos (${porcentaje.toFixed(1)}%)`;
        pdf.text(texto, margin + 5, yPosition);
        yPosition += 6;
      });

      yPosition += 10;
    }

    // Tabla de productos MEJORADA
    checkNewPage(60);
    
    pdf.setFontSize(12);
    pdf.setFont('helvetica', 'bold');
    pdf.text('DETALLE DE PRODUCTOS (Primeros 20)', margin, yPosition);
    yPosition += 15;

    // Headers con columnas más anchas
    pdf.setFontSize(8);
    pdf.setFont('helvetica', 'bold');
    
    const headers = ['Producto', 'Categoría', 'Stock', 'Precio', 'Estado Stock'];
    const columnWidths = [80, 35, 20, 25, 30]; // Aumentar ancho de producto y estado
    let xPosition = margin;

    headers.forEach((header, index) => {
      pdf.text(header, xPosition, yPosition);
      xPosition += columnWidths[index];
    });

    yPosition += 8;
    pdf.line(margin, yPosition - 2, margin + 190, yPosition - 2); // Línea más larga
    yPosition += 5;

    // Datos de la tabla con texto más largo
    pdf.setFontSize(8); // Aumentar tamaño de fuente
    pdf.setFont('helvetica', 'normal');
    
    this.productosSeguras.slice(0, 20).forEach(producto => {
      checkNewPage(12); // Más espacio por fila
      
      xPosition = margin;
      
      // Producto - TEXTO COMPLETO O MÁS LARGO
      const titulo = producto.titulo || 'Sin título';
      const tituloMostrar = this.truncar_texto_pdf(titulo, 50); // Más caracteres
      pdf.text(tituloMostrar, xPosition, yPosition);
      xPosition += columnWidths[0];
      
      // Si el título es muy largo, usar dos líneas
      if (titulo.length > 50) {
        const segundaLinea = titulo.substring(50, 100);
        if (segundaLinea.trim()) {
          pdf.setFontSize(7);
          pdf.text(segundaLinea + '...', margin, yPosition + 3);
          pdf.setFontSize(8);
        }
      }
      
      // Categoría
      const categoria = producto.categoria || 'Sin categoría';
      pdf.text(this.truncar_texto_pdf(categoria, 18), xPosition, yPosition);
      xPosition += columnWidths[1];
      
      // Stock
      pdf.text(this.convertir_a_numero(producto.stock).toString(), xPosition, yPosition);
      xPosition += columnWidths[2];
      
      // Precio
      pdf.text(`$${this.convertir_a_numero(producto.precio).toFixed(0)}`, xPosition, yPosition);
      xPosition += columnWidths[3];
      
      // Estado COMPLETO
      const estado = producto.estado_stock || 'Sin estado';
      pdf.text(estado, xPosition, yPosition); // Sin truncar
      
      yPosition += titulo.length > 50 ? 10 : 7; // Más espacio si hay dos líneas
    });

    if (this.productosSeguras.length > 20) {
      checkNewPage(10);
      pdf.setFont('helvetica', 'italic');
      pdf.text(`... y ${this.productosSeguras.length - 20} productos más`, margin, yPosition);
    }

    // Pie de página
    const pageCount = pdf.internal.pages.length - 1;
    for (let i = 1; i <= pageCount; i++) {
      pdf.setPage(i);
      pdf.setFontSize(8);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(128, 128, 128);
      pdf.text(`Página ${i} de ${pageCount}`, pageWidth - 15, pageHeight - 10, { align: 'right' });
    }

    // Generar nombre del archivo
    const fecha = new Date().toISOString().split('T')[0];
    const nombreArchivo = `reporte_stock_actual_${fecha}.pdf`;

    // Descargar PDF
    pdf.save(nombreArchivo);
    
    this.mostrar_notificacion_exito('Archivo PDF generado exitosamente');

  } catch (error) {
    console.error('Error al generar PDF:', error);
    this.mostrar_notificacion_error('Error al generar el archivo PDF: ' + (error as any).message);
  }
}

// Método mejorado para truncar texto en PDF
  truncar_texto_pdf(texto: string, maxLength: number): string {
    if (!texto) return '';
    if (texto.length <= maxLength) return texto;
    
    // Buscar un espacio cerca del límite
    let corte = maxLength;
    for (let i = maxLength; i > maxLength - 15 && i > 0; i--) {
      if (texto[i] === ' ') {
        corte = i;
        break;
      }
    }
    
    return texto.substring(0, corte) + '...';
  }

// =============== MÉTODOS AUXILIARES AGREGADOS ===============
  truncar_texto_inteligente(texto: string, maxLength: number): string {
    if (!texto) return '';
    if (texto.length <= maxLength) return texto;
    
    // Buscar un espacio cerca del límite para no cortar palabras
    let corte = maxLength;
    for (let i = maxLength; i > maxLength - 10 && i > 0; i--) {
      if (texto[i] === ' ') {
        corte = i;
        break;
      }
    }
    
    return texto.substring(0, corte) + '...';
  }

  dividir_texto_lineas(texto: string, maxPorLinea: number): string[] {
    if (!texto || texto.length <= maxPorLinea) return [texto || ''];
    
    const palabras = texto.split(' ');
    const lineas = [];
    let lineaActual = '';
    
    palabras.forEach(palabra => {
      const nuevaLinea = lineaActual ? lineaActual + ' ' + palabra : palabra;
      if (nuevaLinea.length <= maxPorLinea) {
        lineaActual = nuevaLinea;
      } else {
        if (lineaActual) {
          lineas.push(lineaActual);
          lineaActual = palabra;
        } else {
          lineas.push(palabra.substring(0, maxPorLinea));
          lineaActual = palabra.substring(maxPorLinea);
        }
      }
    });
    
    if (lineaActual) {
      lineas.push(lineaActual);
    }
    
    return lineas;
  }

  formatear_numero_grande(numero: number): string {
    if (numero >= 1000000) {
      return (numero / 1000000).toFixed(1) + 'M';
    } else if (numero >= 1000) {
      return (numero / 1000).toFixed(1) + 'K';
    }
    return numero.toLocaleString('es-ES');
  }

  formatear_dinero_grande(numero: number): string {
    if (numero >= 1000000) {
      return '$' + (numero / 1000000).toFixed(1) + 'M';
    } else if (numero >= 1000) {
      return '$' + (numero / 1000).toFixed(0) + 'K';
    }
    return '$' + numero.toLocaleString('es-ES', {minimumFractionDigits: 0, maximumFractionDigits: 0});
  }

  // =============== NAVEGACIÓN ===============
  regresar() {
    this._router.navigate(['/panel/reportes']);
  }

  // =============== NOTIFICACIONES ===============
  mostrar_notificacion_exito(mensaje: string) {
    iziToast.success({
      title: 'ÉXITO',
      message: mensaje,
      position: 'topRight',
      timeout: 3000
    });
  }

  mostrar_notificacion_error(mensaje: string) {
    iziToast.error({
      title: 'ERROR',
      message: mensaje,
      position: 'topRight',
      timeout: 4000
    });
  }

  mostrar_notificacion_warning(mensaje: string) {
    iziToast.warning({
      title: 'ATENCIÓN',
      message: mensaje,
      position: 'topRight',
      timeout: 3000
    });
  }

  mostrar_notificacion_info(mensaje: string) {
    iziToast.info({
      title: 'INFORMACIÓN',
      message: mensaje,
      position: 'topRight',
      timeout: 3000
    });
  }
}