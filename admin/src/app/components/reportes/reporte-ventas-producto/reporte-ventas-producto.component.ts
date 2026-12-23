import { sessionMarker } from '../../../auth.interceptor';
import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ReportesService } from '../../../services/reportes.service';
import { ProductoService } from '../../../services/producto.service';
import { ReporteVentasProducto } from '../../../models/reportes.model';
import Swal from 'sweetalert2';

declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-reporte-ventas-producto',
  templateUrl: './reporte-ventas-producto.component.html',
  styleUrls: ['./reporte-ventas-producto.component.css']
})
export class ReporteVentasProductoComponent implements OnInit {

  public token: string;
  public reporte: ReporteVentasProducto | null = null;
  public productos: Array<any> = [];
  public load_data = false;
  public filtros = {
    fecha_inicio: new Date(new Date().setMonth(new Date().getMonth() - 1)).toISOString().split('T')[0],
    fecha_fin: new Date().toISOString().split('T')[0],
    productoid: ''
  };
  public page = 1;
  public pageSize = 15;

  constructor(
    private _reportesService: ReportesService,
    private _productoService: ProductoService,
    private _router: Router
  ) {
    this.token = sessionMarker() || '';
  }

  ngOnInit(): void {
    this.cargar_productos();
    this.generar_reporte();
  }

  regresar() {
    this._router.navigate(['/panel/reportes']);
  }

  cargar_productos() {
    this._productoService.listarProductos(this.token).subscribe(
      response => {
        this.productos = response.data || response || [];
      },
      error => {

      }
    );
  }

  generar_reporte() {
    if (!this.validar_fechas()) return;
    
    this.load_data = true;

    
    this._reportesService.reporte_ventas_producto(
      this.filtros.fecha_inicio,
      this.filtros.fecha_fin,
      this.filtros.productoid,
      this.token
    ).subscribe(
      response => {

        this.reporte = response;
        this.load_data = false;

        if (!this.hayDatos) {
          Swal.fire({
            icon: 'info',
            title: 'Sin resultados',
            text: 'No se encontraron ventas de productos en el período seleccionado',
            confirmButtonColor: '#4facfe'
          });
        } else {
          iziToast.success({
            title: 'Reporte generado',
            message: `Se encontraron ${this.reporte?.productos?.length || 0} productos`,
            position: 'topRight'
          });
        }
      },
      error => {
        console.error('Error completo:');
        this.load_data = false;
        this.reporte = null;
        
        Swal.fire({
          icon: 'error',
          title: 'Error al generar reporte',
          text: error.error?.message || 'Error en el servidor',
          confirmButtonColor: '#ef4444'
        });
      }
    );
  }

  validar_fechas(): boolean {
    if (!this.filtros.fecha_inicio || !this.filtros.fecha_fin) {
      Swal.fire({
        icon: 'warning',
        title: 'Fechas requeridas',
        text: 'Por favor selecciona las fechas de inicio y fin',
        confirmButtonColor: '#f59e0b'
      });
      return false;
    }

    if (this.filtros.fecha_inicio > this.filtros.fecha_fin) {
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
      // Resumen del reporte
      const resumenData = [
        ['REPORTE DE VENTAS POR PRODUCTO'],
        ['Período:', `${this.formatear_fecha(this.filtros.fecha_inicio)} - ${this.formatear_fecha(this.filtros.fecha_fin)}`],
        ['Producto específico:', this.filtros.productoid ? this.obtener_nombre_producto(this.filtros.productoid) : 'Todos los productos'],
        [''],
        ['RESUMEN EJECUTIVO'],
        ['Métrica', 'Valor'],
        ['Productos con ventas', this.convertir_a_numero(this.resumenSeguro.total_productos_vendidos)],
        ['Total unidades vendidas', this.convertir_a_numero(this.resumenSeguro.total_unidades_vendidas)],
        ['Total ingresos', `$${this.convertir_a_numero(this.resumenSeguro.total_ingresos).toFixed(2)}`],
        ['Producto más vendido', this.resumenSeguro.producto_mas_vendido || 'N/A'],
        [''],
        ['DETALLE POR PRODUCTO'],
        ['']
      ];

      // Datos del detalle
      const productosData = this.productosSeguras.map(producto => [
        producto.titulo || '',
        producto.categoria || 'Sin categoría',
        this.convertir_a_numero(producto.unidades_vendidas),
        this.convertir_a_numero(producto.numero_ventas),
        `$${this.convertir_a_numero(producto.precio_promedio).toFixed(2)}`,
        `$${this.convertir_a_numero(producto.total_ingresos).toFixed(2)}`,
        this.get_texto_rendimiento(this.convertir_a_numero(producto.unidades_vendidas)),
        this.convertir_a_numero(producto.stock_actual)
      ]);

      // Headers del detalle
      const headers = [
        'Producto',
        'Categoría',
        'Unidades Vendidas',
        'N° Ventas',
        'Precio Promedio',
        'Total Ingresos',
        'Rendimiento',
        'Stock Actual'
      ];

      // Combinar todo
      const finalData = [
        ...resumenData,
        headers,
        ...productosData
      ];

      // Crear workbook
      const XLSX = await import('xlsx');
      const ws = XLSX.utils.aoa_to_sheet(finalData);

      // Configurar anchos de columna
      const columnWidths = [
        { wch: 30 }, // Producto
        { wch: 20 }, // Categoría
        { wch: 15 }, // Unidades Vendidas
        { wch: 10 }, // N° Ventas
        { wch: 15 }, // Precio Promedio
        { wch: 15 }, // Total Ingresos
        { wch: 12 }, // Rendimiento
        { wch: 12 }  // Stock Actual
      ];

      ws['!cols'] = columnWidths;

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Reporte Productos');

      // Generar nombre del archivo
      const fecha_actual = new Date().toISOString().split('T')[0];
      const nombre_archivo = `reporte_ventas_productos_${this.filtros.fecha_inicio}_${this.filtros.fecha_fin}_${fecha_actual}.xlsx`;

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
      const pdf = new jsPDF('landscape'); // ← CAMBIO A ORIENTACIÓN HORIZONTAL
      const pageWidth = pdf.internal.pageSize.getWidth();
  
      // Título principal
      pdf.setFontSize(18);
      pdf.setFont('helvetica', 'bold');
      pdf.text('REPORTE DE VENTAS POR PRODUCTO', pageWidth / 2, 20, { align: 'center' });
  
      // Período
      pdf.setFontSize(11);
      pdf.setFont('helvetica', 'normal');
      pdf.text(`Período: ${this.formatear_fecha(this.filtros.fecha_inicio)} - ${this.formatear_fecha(this.filtros.fecha_fin)}`, pageWidth / 2, 30, { align: 'center' });
      
      if (this.filtros.productoid) {
        const nombreProducto = this.obtener_nombre_producto(this.filtros.productoid);
        pdf.text(`Producto: ${nombreProducto}`, pageWidth / 2, 37, { align: 'center' });
      }
  
      // Fecha de generación
      pdf.setFontSize(9);
      pdf.text(`Generado el: ${new Date().toLocaleDateString('es-ES')} a las ${new Date().toLocaleTimeString('es-ES')}`, pageWidth / 2, 44, { align: 'center' });
  
      // Resumen en cuadros MEJORADOS - AJUSTADOS PARA HORIZONTAL
      const startY = 55;
      const boxWidth = 60; // ← MÁS ANCHO
      const boxHeight = 28;
      const spacing = 15; // ← MÁS ESPACIADO
  
      const metricas = [
        { 
          label: 'Productos\ncon Ventas', 
          valor: this.convertir_a_numero(this.resumenSeguro.total_productos_vendidos).toString(),
          color: [79, 172, 254]
        },
        { 
          label: 'Total\nUnidades', 
          valor: this.formatear_numero_grande(this.convertir_a_numero(this.resumenSeguro.total_unidades_vendidas)),
          color: [40, 167, 69]
        },
        { 
          label: 'Total\nIngresos', 
          valor: this.formatear_dinero_grande(this.convertir_a_numero(this.resumenSeguro.total_ingresos)),
          color: [23, 162, 184]
        },
        { 
          label: 'Producto\nTop Ventas', 
          valor: this.truncar_texto_inteligente(this.resumenSeguro.producto_mas_vendido || 'N/A', 20), // ← MÁS CARACTERES
          color: [255, 193, 7]
        }
      ];
  
      const totalWidth = (boxWidth * metricas.length) + (spacing * (metricas.length - 1));
      const startX = (pageWidth - totalWidth) / 2;
  
      metricas.forEach((metrica, index) => {
        const x = startX + (index * (boxWidth + spacing));
        
        // Fondo del cuadro
        pdf.setDrawColor(metrica.color[0], metrica.color[1], metrica.color[2]);
        pdf.setFillColor(240, 248, 255);
        pdf.rect(x, startY, boxWidth, boxHeight, 'FD');
        
        // Valor principal
        pdf.setFontSize(13);
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(metrica.color[0], metrica.color[1], metrica.color[2]);
        
        const valorLineas = this.dividir_texto_lineas(metrica.valor, 18); // ← MÁS CARACTERES
        const valorStartY = startY + 8 + (valorLineas.length === 1 ? 3 : 0);
        
        valorLineas.forEach((linea, lineaIndex) => {
          pdf.text(linea, x + boxWidth/2, valorStartY + (lineaIndex * 4), { align: 'center' });
        });
        
        // Label
        pdf.setFontSize(7);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(60, 60, 60);
        
        const labelLineas = metrica.label.split('\n');
        const labelStartY = startY + boxHeight - 8;
        
        labelLineas.forEach((linea, lineaIndex) => {
          pdf.text(linea, x + boxWidth/2, labelStartY + (lineaIndex * 3), { align: 'center' });
        });
      });
  
      // Tabla de detalle MEJORADA CON NOMBRES COMPLETOS
      const tableStartY = startY + boxHeight + 15;
      
      const tableColumns = [
        { header: 'Producto', dataKey: 'producto' },
        { header: 'Categoría', dataKey: 'categoria' },
        { header: 'Unidades\nVendidas', dataKey: 'unidades' },
        { header: 'N°\nVentas', dataKey: 'ventas' },
        { header: 'Precio\nPromedio', dataKey: 'precio' },
        { header: 'Total\nIngresos', dataKey: 'ingresos' },
        { header: 'Stock\nActual', dataKey: 'stock' }
      ];
  
      const tableRows = this.productosSeguras.map(producto => ({
        producto: producto.titulo || '', // ← SIN TRUNCAR - NOMBRE COMPLETO
        categoria: this.truncar_texto_inteligente(producto.categoria || 'Sin categoría', 15),
        unidades: this.convertir_a_numero(producto.unidades_vendidas).toLocaleString('es-ES'),
        ventas: this.convertir_a_numero(producto.numero_ventas).toString(),
        precio: `$${this.convertir_a_numero(producto.precio_promedio).toFixed(2)}`,
        ingresos: `$${this.convertir_a_numero(producto.total_ingresos).toLocaleString('es-ES', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`,
        stock: this.convertir_a_numero(producto.stock_actual).toString()
      }));
  
      autoTable(pdf, {
        startY: tableStartY,
        head: [tableColumns.map(col => col.header)],
        body: tableRows.map(row => tableColumns.map(col => row[col.dataKey as keyof typeof row])),
        theme: 'striped',
        headStyles: {
          fillColor: [79, 172, 254],
          textColor: [255, 255, 255],
          fontSize: 9,
          fontStyle: 'bold',
          halign: 'center',
          valign: 'middle'
        },
        bodyStyles: {
          fontSize: 8,
          textColor: [0, 0, 0],
          cellPadding: 4, // ← MÁS PADDING
          valign: 'top'
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252]
        },
        columnStyles: {
          0: { cellWidth: 120, halign: 'left', fontSize: 7 },   // ← PRODUCTO MUY ANCHO
          1: { cellWidth: 30, halign: 'center' },               // Categoría
          2: { cellWidth: 25, halign: 'center' },               // Unidades
          3: { cellWidth: 20, halign: 'center' },               // Ventas
          4: { cellWidth: 25, halign: 'right' },                // Precio
          5: { cellWidth: 30, halign: 'right' },                // Ingresos
          6: { cellWidth: 20, halign: 'center' }                // Stock
        },
        margin: { left: 10, right: 10 },
        // FUNCIÓN MEJORADA PARA MANEJAR TEXTO LARGO
        didParseCell: function(data) {
          if (data.column.index === 0) { // Columna de producto
            const texto = data.cell.raw as string;
            if (texto && texto.length > 50) {
              // Dividir en líneas de máximo 50 caracteres
              const palabras = texto.split(' ');
              const lineas = [];
              let lineaActual = '';
              
              palabras.forEach(palabra => {
                if ((lineaActual + ' ' + palabra).length <= 50) {
                  lineaActual += (lineaActual ? ' ' : '') + palabra;
                } else {
                  if (lineaActual) {
                    lineas.push(lineaActual);
                  }
                  lineaActual = palabra;
                }
              });
              
              if (lineaActual) {
                lineas.push(lineaActual);
              }
              
              // Limitar a máximo 3 líneas para que no sea muy alto
              data.cell.text = lineas.slice(0, 3);
              
              // Ajustar altura de la fila si tiene múltiples líneas
              if (lineas.length > 1) {
                data.row.height = Math.max(data.row.height || 0, lineas.length * 8);
              }
            }
          }
        },
        didDrawPage: (data) => {
          const pageCount = pdf.getNumberOfPages();
          const currentPage = (pdf as any).internal.getCurrentPageInfo().pageNumber;
          
          // Footer
          pdf.setFontSize(8);
          pdf.setTextColor(128, 128, 128);
          pdf.text(`Página ${currentPage} de ${pageCount}`, pageWidth - 15, pdf.internal.pageSize.getHeight() - 10, { align: 'right' });
          
          // Header en páginas adicionales
          if (currentPage > 1) {
            pdf.setFontSize(10);
            pdf.setTextColor(79, 172, 254);
            pdf.text('Reporte de Ventas por Producto (continuación)', 15, 15);
          }
        }
      });
  
      // Generar nombre del archivo
      const fecha_actual = new Date().toISOString().split('T')[0];
      const nombre_archivo = `reporte_ventas_productos_${this.filtros.fecha_inicio}_${this.filtros.fecha_fin}_${fecha_actual}.pdf`;
  
      pdf.save(nombre_archivo);
  
      Swal.fire({
        icon: 'success',
        title: 'PDF generado exitosamente',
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
          // Si una palabra es muy larga, cortarla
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

  obtenerPaginasVisibles(): (number | string)[] {
    const total = this.totalPaginas;
    const actual = this.page;
    const paginas: (number | string)[] = [];
  
    if (total <= 7) {
      // Si hay 7 páginas o menos, mostrar todas
      for (let i = 1; i <= total; i++) {
        paginas.push(i);
      }
    } else {
      // Siempre mostrar la primera página
      paginas.push(1);
  
      if (actual > 4) {
        paginas.push('...');
      }
  
      // Mostrar páginas alrededor de la actual
      const inicio = Math.max(2, actual - 1);
      const fin = Math.min(total - 1, actual + 1);
  
      for (let i = inicio; i <= fin; i++) {
        if (!paginas.includes(i)) {
          paginas.push(i);
        }
      }
  
      if (actual < total - 3) {
        paginas.push('...');
      }
  
      // Siempre mostrar la última página
      if (!paginas.includes(total)) {
        paginas.push(total);
      }
    }
  
    return paginas;
  }

  limpiar_filtros() {
    const hoy = new Date();
    const mesAnterior = new Date();
    mesAnterior.setMonth(hoy.getMonth() - 1);
    
    this.filtros = {
      fecha_inicio: mesAnterior.toISOString().split('T')[0],
      fecha_fin: hoy.toISOString().split('T')[0],
      productoid: ''
    };
    this.page = 1;
    
    this.generar_reporte();
  }

  // Métodos de utilidad
  convertir_a_numero(valor: any): number {
    if (valor === null || valor === undefined || valor === '') {
      return 0;
    }
    const numero = parseFloat(valor);
    return isNaN(numero) ? 0 : numero;
  }

  formatear_fecha(fecha: string): string {
    if (!fecha) return '';
    return new Date(fecha).toLocaleDateString('es-ES');
  }

  obtener_nombre_producto(productoid: string): string {
    const producto = this.productos.find(p => p.productoid.toString() === productoid);
    return producto ? producto.titulo : 'Producto no encontrado';
  }

  get hayDatos(): boolean {
    return !!(this.reporte?.productos && this.reporte.productos.length > 0);
  }

  get productosSeguras() {
    return this.reporte?.productos || [];
  }

  get resumenSeguro() {
    return this.reporte?.resumen || {
      total_productos_vendidos: 0,
      total_unidades_vendidas: 0,
      total_ingresos: 0,
      producto_mas_vendido: 'N/A'
    };
  }

  get_badge_rendimiento(unidades_vendidas: number): string {
    if (unidades_vendidas >= 100) return 'badge-success';
    if (unidades_vendidas >= 50) return 'badge-info';
    if (unidades_vendidas >= 20) return 'badge-warning';
    return 'badge-secondary';
  }

  get_texto_rendimiento(unidades_vendidas: number): string {
    if (unidades_vendidas >= 100) return 'Excelente';
    if (unidades_vendidas >= 50) return 'Bueno';
    if (unidades_vendidas >= 20) return 'Regular';
    return 'Bajo';
  }

  get_badge_stock(stock: number): string {
    if (stock === 0) return 'badge-danger';
    if (stock <= 5) return 'badge-warning';
    if (stock <= 20) return 'badge-info';
    return 'badge-success';
  }

  get totalPaginas(): number {
    return Math.ceil(this.productosSeguras.length / this.pageSize);
  }

  cambiarPagina(pagina: number) {
    if (pagina >= 1 && pagina <= this.totalPaginas) {
      this.page = pagina;
    }
  }
}