import { sessionMarker } from '../../../auth.interceptor';
import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { PromocionService } from '../../../services/promocion.service';
import Swal from 'sweetalert2';

declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-index-promociones',
  templateUrl: './index-promociones.component.html',
  styleUrls: ['./index-promociones.component.css']
})
export class IndexPromocionesComponent implements OnInit {

  public token = sessionMarker() || '';
  
  // Datos
  public promociones: any[] = [];
  public promociones_filtradas: any[] = [];
  
  // Filtros
  public filtros = {
    activo: '',
    tipo_descuento: '',
    busqueda: '',
    desde: '',
    hasta: ''
  };
  
  // Estados
  public load_data = true;
  public mostrar_filtros = true;
  public filtro_busqueda = '';
  public orden_campo = 'fecha_creacion';
  public orden_direccion = 'desc';
  
  // Paginación
  public pagina_actual = 1;
  public registros_por_pagina = 10;

  public Math = Math;

  constructor(
    private _router: Router,
    private _promocionService: PromocionService
  ) { }

  ngOnInit(): void {
    this.cargar_promociones();
  }

  cargar_promociones(): void {
    this.load_data = true;
    
    this._promocionService.listar_promociones(this.filtros).subscribe(
      response => {
        this.promociones = response || [];
        this.aplicar_filtros();
        this.load_data = false;
      },
      error => {
        console.error('Error al cargar promociones:');
        this.load_data = false;
        iziToast.error({
          title: 'Error',
          message: 'Error al cargar las promociones',
          position: 'topRight'
        });
      }
    );
  }

  aplicar_filtros(): void {
    let promociones_temp = [...this.promociones];
    
    // Filtro de búsqueda por texto
    if (this.filtro_busqueda.trim()) {
      const busqueda = this.filtro_busqueda.toLowerCase();
      promociones_temp = promociones_temp.filter(promocion => 
        promocion.codigo.toLowerCase().includes(busqueda) ||
        promocion.nombre.toLowerCase().includes(busqueda) ||
        (promocion.descripcion && promocion.descripcion.toLowerCase().includes(busqueda))
      );
    }
    
    // Ordenamiento
    promociones_temp.sort((a, b) => {
      let valorA: any, valorB: any;
      
      switch (this.orden_campo) {
        case 'codigo':
          valorA = a.codigo;
          valorB = b.codigo;
          break;
        case 'nombre':
          valorA = a.nombre;
          valorB = b.nombre;
          break;
        case 'tipo_descuento':
          valorA = a.tipo_descuento;
          valorB = b.tipo_descuento;
          break;
        case 'valor_descuento':
          valorA = a.valor_descuento;
          valorB = b.valor_descuento;
          break;
        case 'fecha_inicio':
          valorA = new Date(a.fecha_inicio);
          valorB = new Date(b.fecha_inicio);
          break;
        case 'fecha_fin':
          valorA = new Date(a.fecha_fin);
          valorB = b.fecha_fin;
          break;
        case 'usos':
          valorA = a.total_usos || 0;
          valorB = b.total_usos || 0;
          break;
        case 'estado':
          valorA = a.estado_promocion;
          valorB = b.estado_promocion;
          break;
        default:
          valorA = new Date(a.fecha_creacion);
          valorB = new Date(b.fecha_creacion);
      }
      
      if (this.orden_direccion === 'asc') {
        return valorA > valorB ? 1 : -1;
      } else {
        return valorA < valorB ? 1 : -1;
      }
    });
    
    this.promociones_filtradas = promociones_temp;
    this.pagina_actual = 1;
  }

  cambiar_orden(campo: string): void {
    if (this.orden_campo === campo) {
      this.orden_direccion = this.orden_direccion === 'asc' ? 'desc' : 'asc';
    } else {
      this.orden_campo = campo;
      this.orden_direccion = 'desc';
    }
    this.aplicar_filtros();
  }

  obtener_promociones_paginadas() {
    const inicio = (this.pagina_actual - 1) * this.registros_por_pagina;
    const fin = inicio + this.registros_por_pagina;
    return this.promociones_filtradas.slice(inicio, fin);
  }

  get total_paginas() {
    return Math.ceil(this.promociones_filtradas.length / this.registros_por_pagina);
  }

  cambiar_pagina(pagina: number): void {
    if (pagina >= 1 && pagina <= this.total_paginas) {
      this.pagina_actual = pagina;
    }
  }

  filtrar(): void {
    this.cargar_promociones();
  }

  limpiar_filtros(): void {
    this.filtros = {
      activo: '',
      tipo_descuento: '',
      busqueda: '',
      desde: '',
      hasta: ''
    };
    this.filtro_busqueda = '';
    this.cargar_promociones();
  }

  // ======================== ACCIONES CRUD ========================

  eliminar_promocion(promocion: any): void {
    Swal.fire({
      title: '¿Estás seguro?',
      text: `¿Deseas eliminar la promoción "${promocion.nombre}"?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#d33',
      cancelButtonColor: '#3085d6',
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar'
    }).then((result) => {
      if (result.isConfirmed) {
        this._promocionService.eliminar_promocion(promocion.promocionid).subscribe(
          response => {
            Swal.fire({ title: '¡Eliminado!', text: response.message, icon: 'success' });
            this.cargar_promociones();
          },
          error => {
            console.error('Error al eliminar:');
            Swal.fire({ title: 'Error', text: error.error?.error || 'Error al eliminar la promoción', icon: 'error' });
          }
        );
      }
    });
  }

  cambiar_estado(promocion: any): void {
    const nuevoEstado = !promocion.activo;
    const mensaje = nuevoEstado ? 'activar' : 'desactivar';
    
    Swal.fire({
      title: '¿Confirmar cambio?',
      text: `¿Deseas ${mensaje} la promoción "${promocion.nombre}"?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#6c757d',
      confirmButtonText: `Sí, ${mensaje}`,
      cancelButtonText: 'Cancelar'
    }).then((result) => {
      if (result.isConfirmed) {
        const datosActualizacion = {
          ...promocion,
          activo: nuevoEstado
        };
        
        this._promocionService.actualizar_promocion(promocion.promocionid, datosActualizacion).subscribe(
          response => {
            Swal.fire('¡Actualizado!', `Promoción ${nuevoEstado ? 'activada' : 'desactivada'} con éxito`, 'success');
            this.cargar_promociones();
          },
          error => {
            console.error('Error al cambiar estado:');
            Swal.fire('Error', 'Error al cambiar el estado de la promoción', 'error');
          }
        );
      }
    });
  }

  // ======================== EXPORTACIÓN PDF ========================

  async exportar_pdf(): Promise<void> {
    if (this.promociones_filtradas.length === 0) {
      Swal.fire({
        icon: 'warning',
        title: 'Sin datos',
        text: 'No hay promociones para exportar',
        confirmButtonColor: '#ffc107'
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

      // ================= ENCABEZADO =================
      doc.setFillColor(23, 162, 184);
      doc.rect(15, 10, pageWidth - 30, 25, 'F');
      
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(255, 255, 255);
      doc.text('REPORTE DE PROMOCIONES Y CUPONES', pageWidth / 2, 25, { align: 'center' });
      
      yPosition = 45;

      // ================= INFORMACIÓN DEL REPORTE =================
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(0, 0, 0);
      
      const filtrosInfo = [
        `Total de promociones: ${this.promociones_filtradas.length}`,
        `Filtros aplicados: ${this.obtener_filtros_aplicados()}`,
        `Generado: ${this.obtener_fecha_hora_actual()}`
      ];

      filtrosInfo.forEach((info, index) => {
        doc.text(info, 20, yPosition + (index * 5));
      });
      
      yPosition += 25;

      // ================= RESUMEN ESTADÍSTICAS =================
      const resumen = this.calcular_resumen_promociones();
      
      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.text('RESUMEN EJECUTIVO', 20, yPosition);
      yPosition += 10;

      const resumenData = [
        ['Total Promociones', resumen.total.toString()],
        ['Promociones Activas', resumen.activas.toString()],
        ['Promociones Expiradas', resumen.expiradas.toString()],
        ['Total Usos Registrados', resumen.total_usos.toString()],
        ['Por Porcentaje', resumen.por_porcentaje.toString()],
        ['Por Monto Fijo', resumen.por_monto_fijo.toString()],
        ['Envío Gratis', resumen.envio_gratis.toString()]
      ];

      autoTable(doc, {
        startY: yPosition,
        head: [['Métrica', 'Valor']],
        body: resumenData,
        theme: 'grid',
        headStyles: { 
          fillColor: [23, 162, 184],
          textColor: [255, 255, 255],
          fontSize: 11,
          fontStyle: 'bold'
        },
        bodyStyles: { fontSize: 10 },
        columnStyles: {
          0: { cellWidth: 80 },
          1: { cellWidth: 30, halign: 'center' }
        },
        margin: { left: 20, right: 20 }
      });

      yPosition = (doc as any).lastAutoTable.finalY + 15;

      // ================= NUEVA PÁGINA PARA DETALLE =================
      doc.addPage();
      yPosition = 20;

      doc.setFontSize(16);
      doc.setFont('helvetica', 'bold');
      doc.text('DETALLE DE PROMOCIONES', 20, yPosition);
      
      yPosition += 15;

      // ================= TABLA PRINCIPAL =================
      const tableHeaders = [
        'Código', 'Nombre', 'Tipo Descuento', 'Valor', 'Vigencia', 'Usos', 'Estado', 'Creador'
      ];

      const tableData = this.promociones_filtradas.map(promocion => [
        promocion.codigo,
        this.truncar_texto(promocion.nombre, 25),
        this.getTipoDescuentoText(promocion.tipo_descuento),
        this.formatearValorDescuento(promocion),
        `${this.formatear_fecha_simple(promocion.fecha_inicio)}\n${this.formatear_fecha_simple(promocion.fecha_fin)}`,
        `${promocion.total_usos || 0}${promocion.limite_usos ? '/' + promocion.limite_usos : ''}`,
        promocion.estado_promocion,
        this.truncar_texto(promocion.creador || 'Sistema', 20)
      ]);

      autoTable(doc, {
        startY: yPosition,
        head: [tableHeaders],
        body: tableData,
        theme: 'striped',
        headStyles: { 
          fillColor: [23, 162, 184],
          textColor: [255, 255, 255],
          fontSize: 9,
          fontStyle: 'bold',
          halign: 'center'
        },
        bodyStyles: { 
          fontSize: 8, 
          cellPadding: 3,
          valign: 'top'
        },
        columnStyles: {
          0: { cellWidth: 25, halign: 'center' },  // Código
          1: { cellWidth: 50, halign: 'left' },    // Nombre
          2: { cellWidth: 25, halign: 'center' },  // Tipo
          3: { cellWidth: 20, halign: 'center' },  // Valor
          4: { cellWidth: 30, halign: 'center' },  // Vigencia
          5: { cellWidth: 20, halign: 'center' },  // Usos
          6: { cellWidth: 25, halign: 'center' },  // Estado
          7: { cellWidth: 35, halign: 'left' }     // Creador
        },
        margin: { left: 15, right: 15 },
        didDrawPage: (data) => {
          doc.setFontSize(8);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(128, 128, 128);
          const pageNumber = doc.getCurrentPageInfo().pageNumber;
          doc.text(
            `Página ${pageNumber} - Reporte generado el ${this.obtener_fecha_hora_actual()}`, 
            pageWidth / 2, 
            pageHeight - 10, 
            { align: 'center' }
          );
        }
      });

      // ================= GUARDAR ARCHIVO =================
      const fileName = `Promociones_${new Date().toISOString().split('T')[0]}.pdf`;
      doc.save(fileName);

      Swal.fire({
        icon: 'success',
        title: '¡PDF Generado!',
        text: `Archivo descargado: ${fileName}`,
        confirmButtonColor: '#28a745',
        timer: 3000,
        timerProgressBar: true
      });

    } catch (error) {
      console.error('Error al generar PDF:');
      Swal.fire({
        icon: 'error',
        title: 'Error',
        text: 'Error al generar el archivo PDF',
        confirmButtonColor: '#dc3545'
      });
    }
  }

  // ======================== EXPORTACIÓN EXCEL ========================

  async exportar_excel(): Promise<void> {
    if (this.promociones_filtradas.length === 0) {
      Swal.fire({
        icon: 'warning',
        title: 'Sin datos',
        text: 'No hay promociones para exportar',
        confirmButtonColor: '#ffc107'
      });
      return;
    }

    const datos_exportar = this._promocionService.preparar_datos_exportacion(this.promociones_filtradas);
    
    const XLSX = await import('xlsx');
    const ws = XLSX.utils.json_to_sheet(datos_exportar);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Promociones');

    // Ajustar ancho de columnas
    const wscols = [
      { wch: 15 }, // Código
      { wch: 30 }, // Nombre
      { wch: 40 }, // Descripción
      { wch: 15 }, // Tipo Descuento
      { wch: 15 }, // Valor Descuento
      { wch: 15 }, // Descuento Máximo
      { wch: 15 }, // Monto Mínimo
      { wch: 15 }, // Fecha Inicio
      { wch: 15 }, // Fecha Fin
      { wch: 15 }, // Límite Usos
      { wch: 15 }, // Usos Actuales
      { wch: 15 }, // Límite por Usuario
      { wch: 15 }, // Estado
      { wch: 10 }, // Activo
      { wch: 15 }, // Visible Público
      { wch: 15 }, // Código Automático
      { wch: 25 }, // Creador
      { wch: 15 }  // Fecha Creación
    ];
    ws['!cols'] = wscols;

    const fecha_actual = new Date().toISOString().split('T')[0];
    const nombre_archivo = `promociones_${fecha_actual}.xlsx`;
    
    XLSX.writeFile(wb, nombre_archivo);

    Swal.fire({
      icon: 'success',
      title: 'Promociones exportadas',
      text: `Se ha descargado el archivo: ${nombre_archivo}`,
      confirmButtonColor: '#28a745',
      timer: 3000,
      timerProgressBar: true
    });
  }

  // ======================== MÉTODOS AUXILIARES ========================

  getBadgeClass(estado: string): string {
    switch (estado.toLowerCase()) {
      case 'activa': return 'badge-success';
      case 'programada': return 'badge-info';
      case 'expirada': return 'badge-secondary';
      case 'inactiva': return 'badge-warning';
      case 'agotada': return 'badge-danger';
      default: return 'badge-secondary';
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

  formatearValorDescuento(promocion: any): string {
    switch (promocion.tipo_descuento) {
      case 'porcentaje':
        return `${promocion.valor_descuento}%`;
      case 'monto_fijo':
        return `$${promocion.valor_descuento}`;
      case 'envio_gratis':
        return 'Gratis';
      default:
        return promocion.valor_descuento;
    }
  }

  obtener_icono_orden(campo: string): string {
    if (this.orden_campo !== campo) return 'fa-sort';
    return this.orden_direccion === 'asc' ? 'fa-sort-up' : 'fa-sort-down';
  }

  formatear_fecha_simple(fecha: string): string {
    if (!fecha) return 'N/A';
    return new Date(fecha).toLocaleDateString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit'
    });
  }

  truncar_texto(texto: string, maxLength: number): string {
    if (!texto) return 'N/A';
    return texto.length > maxLength ? texto.substring(0, maxLength) + '...' : texto;
  }

  obtener_filtros_aplicados(): string {
    const filtrosActivos = [];
    if (this.filtros.activo) filtrosActivos.push(`Estado: ${this.filtros.activo}`);
    if (this.filtros.tipo_descuento) filtrosActivos.push(`Tipo: ${this.filtros.tipo_descuento}`);
    if (this.filtros.busqueda) filtrosActivos.push(`Búsqueda: ${this.filtros.busqueda}`);
    if (this.filtros.desde) filtrosActivos.push(`Desde: ${this.filtros.desde}`);
    if (this.filtros.hasta) filtrosActivos.push(`Hasta: ${this.filtros.hasta}`);
    
    return filtrosActivos.length > 0 ? filtrosActivos.join(', ') : 'Ninguno';
  }

  obtener_fecha_hora_actual(): string {
    return new Date().toLocaleString('es-ES');
  }

  calcular_resumen_promociones(): any {
    return {
      total: this.promociones_filtradas.length,
      activas: this.promociones_filtradas.filter(p => p.estado_promocion === 'Activa').length,
      expiradas: this.promociones_filtradas.filter(p => p.estado_promocion === 'Expirada').length,
      total_usos: this.promociones_filtradas.reduce((sum, p) => sum + (p.total_usos || 0), 0),
      por_porcentaje: this.promociones_filtradas.filter(p => p.tipo_descuento === 'porcentaje').length,
      por_monto_fijo: this.promociones_filtradas.filter(p => p.tipo_descuento === 'monto_fijo').length,
      envio_gratis: this.promociones_filtradas.filter(p => p.tipo_descuento === 'envio_gratis').length
    };
  }
}