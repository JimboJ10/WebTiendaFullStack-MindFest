import { sessionMarker } from '../../../auth.interceptor';
import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ReportesService } from '../../../services/reportes.service';
import { ReporteVentasCliente, ClienteVenta } from '../../../models/reportes.model';
import Swal from 'sweetalert2';

declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-reporte-ventas-cliente',
  templateUrl: './reporte-ventas-cliente.component.html',
  styleUrls: ['./reporte-ventas-cliente.component.css']
})
export class ReporteVentasClienteComponent implements OnInit {

  public token: string;
  public reporte: ReporteVentasCliente | null = null;
  public load_data = false;
  public filtros = {
    fecha_inicio: new Date(new Date().setMonth(new Date().getMonth() - 3)).toISOString().split('T')[0],
    fecha_fin: new Date().toISOString().split('T')[0],
    limite: '50',
    pais: '',
    min_compras: ''
  };
  public page = 1;
  public pageSize = 15;
  public paises: string[] = [];
  public Math = Math;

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

    
    this._reportesService.reporte_ventas_cliente(
      this.filtros.fecha_inicio,
      this.filtros.fecha_fin,
      this.filtros.limite,
      this.filtros.pais,
      this.filtros.min_compras,
      this.token
    ).subscribe(
      response => {

        this.reporte = response;
        this.extraer_paises();
        this.load_data = false;

        if (!this.hayDatos) {
          Swal.fire({
            icon: 'info',
            title: 'Sin resultados',
            text: 'No se encontraron clientes con ventas en el período seleccionado',
            confirmButtonColor: '#fa709a'
          });
        } else {
          iziToast.success({
            title: 'Reporte generado',
            message: `Se encontraron ${this.reporte?.clientes?.length || 0} clientes`,
            position: 'topRight'
          });
        }
      },
      error => {
        console.error('Error en reporte de clientes:');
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

  extraer_paises() {
    if (this.reporte?.clientes) {
      const paisesUnicos = [...new Set(this.reporte.clientes.map(c => c.pais))];
      this.paises = paisesUnicos.filter(p => p && p !== 'No especificado').sort();
    }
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
        ['REPORTE DE VENTAS POR CLIENTE'],
        ['Período:', `${this.formatear_fecha(this.filtros.fecha_inicio)} - ${this.formatear_fecha(this.filtros.fecha_fin)}`],
        ['País:', this.filtros.pais || 'Todos los países'],
        ['Mínimo compras:', this.filtros.min_compras || 'Sin filtro'],
        ['Límite:', `${this.filtros.limite} clientes`],
        [''],
        ['RESUMEN EJECUTIVO'],
        ['Métrica', 'Valor'],
        ['Total clientes registrados', this.convertir_a_numero(this.resumenSeguro.total_clientes)],
        ['Clientes activos', this.convertir_a_numero(this.resumenSeguro.total_clientes_activos)],
        ['Total facturado', `$${this.convertir_a_numero(this.resumenSeguro.total_facturado).toFixed(2)}`],
        ['Promedio por cliente', `$${this.convertir_a_numero(this.resumenSeguro.promedio_facturado_por_cliente).toFixed(2)}`],
        ['Cliente top', this.resumenSeguro.cliente_top || 'N/A'],
        [''],
        ['DETALLE POR CLIENTE'],
        ['']
      ];

      // Datos del detalle
      const clientesData = this.clientesSeguras.map(cliente => [
        cliente.cliente || '',
        cliente.email || '',
        cliente.pais || 'Sin especificar',
        this.obtener_dni_seguro(cliente),
        this.obtener_telefono_seguro(cliente),
        this.convertir_a_numero(cliente.total_compras),
        this.convertir_a_numero(cliente.total_productos_comprados),
        `$${this.convertir_a_numero(cliente.total_gastado).toFixed(2)}`,
        `$${this.convertir_a_numero(cliente.promedio_compra).toFixed(2)}`,
        this.formatear_fecha(cliente.ultima_compra),
        this.formatear_tiempo_desde_compra(cliente),
        this.get_texto_actividad_tiempo(cliente),
        this.formatear_fecha(cliente.primera_compra || '')
      ]);

      // Headers del detalle
      const headers = [
        'Cliente',
        'Email',
        'País',
        'DNI',
        'Teléfono',
        'Total Compras',
        'Productos Comprados',
        'Total Gastado',
        'Promedio Compra',
        'Última Compra',
        'Tiempo desde Compra',
        'Estado',
        'Primera Compra'
      ];

      // Combinar todo
      const finalData = [
        ...resumenData,
        headers,
        ...clientesData
      ];

      // Crear workbook
      const XLSX = await import('xlsx');
      const ws = XLSX.utils.aoa_to_sheet(finalData);

      // Configurar anchos de columna
      const columnWidths = [
        { wch: 25 }, // Cliente
        { wch: 30 }, // Email
        { wch: 15 }, // País
        { wch: 15 }, // DNI
        { wch: 15 }, // Teléfono
        { wch: 12 }, // Total Compras
        { wch: 18 }, // Productos Comprados
        { wch: 15 }, // Total Gastado
        { wch: 15 }, // Promedio Compra
        { wch: 15 }, // Última Compra
        { wch: 20 }, // Tiempo desde Compra
        { wch: 12 }, // Estado
        { wch: 15 }  // Primera Compra
      ];

      ws['!cols'] = columnWidths;

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Reporte Clientes');

      // Generar nombre del archivo
      const fecha_actual = new Date().toISOString().split('T')[0];
      const nombre_archivo = `reporte_ventas_clientes_${this.filtros.fecha_inicio}_${this.filtros.fecha_fin}_${fecha_actual}.xlsx`;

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
      const pdf = new jsPDF('landscape');
      const pageWidth = pdf.internal.pageSize.getWidth();

      // Título principal
      pdf.setFontSize(18);
      pdf.setFont('helvetica', 'bold');
      pdf.text('REPORTE DE VENTAS POR CLIENTE', pageWidth / 2, 20, { align: 'center' });

      // Período y filtros
      pdf.setFontSize(11);
      pdf.setFont('helvetica', 'normal');
      pdf.text(`Período: ${this.formatear_fecha(this.filtros.fecha_inicio)} - ${this.formatear_fecha(this.filtros.fecha_fin)}`, pageWidth / 2, 30, { align: 'center' });
      
      let filtrosTexto = [];
      if (this.filtros.pais) filtrosTexto.push(`País: ${this.filtros.pais}`);
      if (this.filtros.min_compras) filtrosTexto.push(`Mín. compras: ${this.filtros.min_compras}`);
      filtrosTexto.push(`Límite: ${this.filtros.limite} clientes`);
      
      if (filtrosTexto.length > 0) {
        pdf.text(filtrosTexto.join(' | '), pageWidth / 2, 37, { align: 'center' });
      }

      // Fecha de generación
      pdf.setFontSize(9);
      pdf.text(`Generado el: ${new Date().toLocaleDateString('es-ES')} a las ${new Date().toLocaleTimeString('es-ES')}`, pageWidth / 2, 44, { align: 'center' });

      // Resumen en cuadros
      const startY = 55;
      const boxWidth = 60;
      const boxHeight = 28;
      const spacing = 15;

      const metricas = [
        { 
          label: 'Total\nClientes', 
          valor: this.convertir_a_numero(this.resumenSeguro.total_clientes).toString(),
          color: [79, 172, 254]
        },
        { 
          label: 'Clientes\nActivos', 
          valor: this.convertir_a_numero(this.resumenSeguro.total_clientes_activos).toString(),
          color: [40, 167, 69]
        },
        { 
          label: 'Total\nFacturado', 
          valor: this.formatear_dinero_grande(this.convertir_a_numero(this.resumenSeguro.total_facturado)),
          color: [23, 162, 184]
        },
        { 
          label: 'Promedio\npor Cliente', 
          valor: this.formatear_dinero_grande(this.convertir_a_numero(this.resumenSeguro.promedio_facturado_por_cliente)),
          color: [255, 193, 7]
        }
      ];

      const totalWidth = (boxWidth * metricas.length) + (spacing * (metricas.length - 1));
      const startX = (pageWidth - totalWidth) / 2;

      metricas.forEach((metrica, index) => {
        const x = startX + (index * (boxWidth + spacing));
        
        pdf.setDrawColor(metrica.color[0], metrica.color[1], metrica.color[2]);
        pdf.setFillColor(240, 248, 255);
        pdf.rect(x, startY, boxWidth, boxHeight, 'FD');
        
        pdf.setFontSize(13);
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(metrica.color[0], metrica.color[1], metrica.color[2]);
        
        const valorLineas = this.dividir_texto_lineas(metrica.valor, 18);
        const valorStartY = startY + 8 + (valorLineas.length === 1 ? 3 : 0);
        
        valorLineas.forEach((linea, lineaIndex) => {
          pdf.text(linea, x + boxWidth/2, valorStartY + (lineaIndex * 4), { align: 'center' });
        });
        
        pdf.setFontSize(7);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(60, 60, 60);
        
        const labelLineas = metrica.label.split('\n');
        const labelStartY = startY + boxHeight - 8;
        
        labelLineas.forEach((linea, lineaIndex) => {
          pdf.text(linea, x + boxWidth/2, labelStartY + (lineaIndex * 3), { align: 'center' });
        });
      });

      // Tabla de detalle
      const tableStartY = startY + boxHeight + 15;
      
      const tableColumns = [
        { header: 'Cliente', dataKey: 'cliente' },
        { header: 'Email', dataKey: 'email' },
        { header: 'País', dataKey: 'pais' },
        { header: 'Compras', dataKey: 'compras' },
        { header: 'Total Gastado', dataKey: 'gastado' },
        { header: 'Promedio', dataKey: 'promedio' },
        { header: 'Última Compra', dataKey: 'ultima' },
        { header: 'Estado', dataKey: 'estado' }
      ];

      const tableRows = this.clientesSeguras.map(cliente => ({
        cliente: this.truncar_texto_inteligente(cliente.cliente || '', 20),
        email: this.truncar_texto_inteligente(cliente.email || '', 25),
        pais: cliente.pais || 'N/E',
        compras: this.convertir_a_numero(cliente.total_compras).toString(),
        gastado: `$${this.convertir_a_numero(cliente.total_gastado).toLocaleString('es-ES', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`,
        promedio: `$${this.convertir_a_numero(cliente.promedio_compra).toFixed(2)}`,
        ultima: this.formatear_fecha_corta(cliente.ultima_compra),
        estado: this.get_texto_actividad_tiempo(cliente)
      }));

      autoTable(pdf, {
        startY: tableStartY,
        head: [tableColumns.map(col => col.header)],
        body: tableRows.map(row => tableColumns.map(col => row[col.dataKey as keyof typeof row])),
        theme: 'striped',
        headStyles: {
          fillColor: [250, 112, 154],
          textColor: [255, 255, 255],
          fontSize: 9,
          fontStyle: 'bold',
          halign: 'center',
          valign: 'middle'
        },
        bodyStyles: {
          fontSize: 8,
          textColor: [0, 0, 0],
          cellPadding: 4,
          valign: 'top'
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252]
        },
        columnStyles: {
          0: { cellWidth: 40, halign: 'left' },     // Cliente
          1: { cellWidth: 50, halign: 'left' },     // Email
          2: { cellWidth: 25, halign: 'center' },   // País
          3: { cellWidth: 20, halign: 'center' },   // Compras
          4: { cellWidth: 25, halign: 'right' },    // Total Gastado
          5: { cellWidth: 20, halign: 'right' },    // Promedio
          6: { cellWidth: 25, halign: 'center' },   // Última Compra
          7: { cellWidth: 20, halign: 'center' }    // Estado
        },
        margin: { left: 10, right: 10 },
        didDrawPage: (data) => {
          const pageCount = pdf.getNumberOfPages();
          const currentPage = (pdf as any).internal.getCurrentPageInfo().pageNumber;
          
          pdf.setFontSize(8);
          pdf.setTextColor(128, 128, 128);
          pdf.text(`Página ${currentPage} de ${pageCount}`, pageWidth - 15, pdf.internal.pageSize.getHeight() - 10, { align: 'right' });
          
          if (currentPage > 1) {
            pdf.setFontSize(10);
            pdf.setTextColor(250, 112, 154);
            pdf.text('Reporte de Ventas por Cliente (continuación)', 15, 15);
          }
        }
      });

      // Generar nombre del archivo
      const fecha_actual = new Date().toISOString().split('T')[0];
      const nombre_archivo = `reporte_ventas_clientes_${this.filtros.fecha_inicio}_${this.filtros.fecha_fin}_${fecha_actual}.pdf`;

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

  limpiar_filtros() {
    const hoy = new Date();
    const tresMesesAntes = new Date();
    tresMesesAntes.setMonth(hoy.getMonth() - 3);
    
    this.filtros = {
      fecha_inicio: tresMesesAntes.toISOString().split('T')[0],
      fecha_fin: hoy.toISOString().split('T')[0],
      limite: '50',
      pais: '',
      min_compras: ''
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
    if (!fecha) return 'N/A';
    return new Date(fecha).toLocaleDateString('es-ES');
  }

  formatear_fecha_corta(fecha: string): string {
    if (!fecha) return 'N/A';
    return new Date(fecha).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: '2-digit' });
  }

  formatear_tiempo_desde_compra(cliente: ClienteVenta): string {
    if (!cliente.ultima_compra) return 'N/A';
    
    const ultimaCompra = new Date(cliente.ultima_compra);
    const ahora = new Date();
    const diferenciaMs = ahora.getTime() - ultimaCompra.getTime();
    
    const horas = Math.floor(diferenciaMs / (1000 * 60 * 60));
    
    if (horas < 1) {
      const minutos = Math.floor(diferenciaMs / (1000 * 60));
      return `Hace ${minutos} min`;
    } else if (horas < 24) {
      return `Hace ${horas}h`;
    } else {
      const dias = Math.floor(horas / 24);
      if (dias === 1) {
        return 'Hace 1 día';
      } else if (dias < 30) {
        return `Hace ${dias} días`;
      } else if (dias < 365) {
        const meses = Math.floor(dias / 30);
        return `Hace ${meses} ${meses === 1 ? 'mes' : 'meses'}`;
      } else {
        const años = Math.floor(dias / 365);
        return `Hace ${años} ${años === 1 ? 'año' : 'años'}`;
      }
    }
  }

  formatear_moneda(cantidad: number): string {
    return new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: 'USD'
    }).format(cantidad || 0);
  }

  obtener_dni_seguro(cliente: ClienteVenta): string {
    return cliente.dni && cliente.dni.trim() !== '' ? cliente.dni : 'Sin DNI';
  }

  obtener_telefono_seguro(cliente: ClienteVenta): string {
    return cliente.telefono && cliente.telefono.trim() !== '' ? cliente.telefono : 'Sin teléfono';
  }

  get_badge_actividad_tiempo(cliente: ClienteVenta): string {
    if (!cliente.ultima_compra) return 'badge-secondary';
    
    const ultimaCompra = new Date(cliente.ultima_compra);
    const ahora = new Date();
    const horas = Math.floor((ahora.getTime() - ultimaCompra.getTime()) / (1000 * 60 * 60));
    
    if (horas <= 24) return 'badge-success';
    if (horas <= 168) return 'badge-info';
    if (horas <= 720) return 'badge-warning';
    return 'badge-danger';
  }

  get_texto_actividad_tiempo(cliente: ClienteVenta): string {
    if (!cliente.ultima_compra) return 'N/A';
    
    const ultimaCompra = new Date(cliente.ultima_compra);
    const ahora = new Date();
    const horas = Math.floor((ahora.getTime() - ultimaCompra.getTime()) / (1000 * 60 * 60));
    
    if (horas <= 24) return 'Muy Activo';
    if (horas <= 168) return 'Activo';
    if (horas <= 720) return 'Moderado';
    return 'Inactivo';
  }

  get hayDatos(): boolean {
    return !!(this.reporte?.clientes && this.reporte.clientes.length > 0);
  }

  get clientesSeguras(): ClienteVenta[] {
    return this.reporte?.clientes || [];
  }

  get resumenSeguro() {
    return this.reporte?.resumen || {
      total_clientes: 0,
      total_clientes_activos: 0,
      total_facturado: 0,
      promedio_facturado_por_cliente: 0,
      cliente_top: 'N/A'
    };
  }

  get totalPaginas(): number {
    return Math.ceil(this.clientesSeguras.length / this.pageSize);
  }

  cambiarPagina(pagina: number) {
    if (pagina >= 1 && pagina <= this.totalPaginas) {
      this.page = pagina;
    }
  }

  // Métodos auxiliares para PDF
  truncar_texto_inteligente(texto: string, maxLength: number): string {
    if (!texto) return '';
    if (texto.length <= maxLength) return texto;
    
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
        if (!paginas.includes(i)) {
          paginas.push(i);
        }
      }

      if (actual < total - 3) {
        paginas.push('...');
      }

      if (!paginas.includes(total)) {
        paginas.push(total);
      }
    }

    return paginas;
  }

  ajustar_filtros_sugeridos() {
    const hoy = new Date();
    const seiseMesesAntes = new Date();
    seiseMesesAntes.setMonth(hoy.getMonth() - 6);
    
    this.filtros = {
      fecha_inicio: seiseMesesAntes.toISOString().split('T')[0],
      fecha_fin: hoy.toISOString().split('T')[0],
      limite: '100',
      pais: '',
      min_compras: '1'
    };
    this.page = 1;
    
    Swal.fire({
      icon: 'info',
      title: 'Filtros ajustados',
      text: 'Se han aplicado filtros sugeridos para ampliar la búsqueda',
      confirmButtonColor: '#fa709a',
      timer: 2000,
      timerProgressBar: true
    });
    
    this.generar_reporte();
  }
}