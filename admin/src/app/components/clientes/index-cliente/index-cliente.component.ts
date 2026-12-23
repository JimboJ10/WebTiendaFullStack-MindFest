import { Component, OnInit } from '@angular/core';
import { ClienteService } from '../../../services/cliente.service';

declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-index-cliente',
  templateUrl: './index-cliente.component.html',
  styleUrls: ['./index-cliente.component.css']
})
export class IndexClienteComponent implements OnInit {
  clientes: any[] = [];
  filtro_apellidos = "";
  filtro_correo = "";
  page = 1;
  pageSize = 7;
  exportandoPDF = false;
  exportandoExcel = false;

  constructor(private _clienteService: ClienteService,) {}

  ngOnInit(): void {
    this.listarClientes(null, null);
  }

  listarClientes(tipo: string | null, filtro: string | null) {
    this._clienteService.listar_clientes(tipo, filtro).subscribe(
      (data: any) => {
        this.clientes = data;
      },
      (error) => {
        console.error('Error al listar clientes');
      }
    );
  }

  filtro(tipo: string) {
    if (tipo === 'apellidos') {
      this.listarClientes('apellidos', this.filtro_apellidos);
    } else if (tipo === 'correo') {
      this.listarClientes('correo', this.filtro_correo);
    }
  }

  eliminar(usuarioid: any) {
    this._clienteService.eliminar_cliente(usuarioid).subscribe(
      response => {
        iziToast.success({
          title: 'Success',
          message: 'Cliente eliminado correctamente',
          position: 'topRight'
        });
        this.listarClientes(null, null);
      },
      error => {
        iziToast.error({
          title: 'Error',
          message: 'Error al eliminar cliente',
          position: 'topRight'
        });
      }
    );
  }

  async exportarPDF(): Promise<void> {
    if (this.clientes.length === 0) {
      iziToast.warning({
        title: 'Advertencia',
        message: 'No hay clientes para exportar',
        position: 'topRight'
      });
      return;
    }

    this.exportandoPDF = true;

    try {
      // Crear nuevo documento PDF
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([
        import('jspdf'), import('jspdf-autotable')
      ]);
      const doc = new jsPDF();
      
      // Configurar título
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.text('REPORTE DE CLIENTES', 105, 20, { align: 'center' });
      
      // Subtítulo con fecha
      doc.setFontSize(12);
      doc.setFont('helvetica', 'normal');
      const fechaActual = new Date().toLocaleDateString('es-ES', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
      doc.text(`Generado el: ${fechaActual}`, 105, 30, { align: 'center' });
      
      // Información adicional
      doc.setFontSize(10);
      doc.text(`Total de clientes: ${this.clientes.length}`, 20, 40);
      
      // Preparar datos para la tabla
      const headers = [
        ['#', 'DNI', 'Nombres', 'Apellidos', 'Email', 'País', 'Teléfono', 'F. Nacimiento', 'Género']
      ];
      
      const data = this.clientes.map((cliente, index) => [
        (index + 1).toString(),
        cliente.dni || 'N/A',
        cliente.nombres || 'N/A',
        cliente.apellidos || 'N/A',
        cliente.email || 'N/A',
        cliente.pais || 'N/A',
        cliente.telefono || 'N/A',
        cliente.fNacimiento ? new Date(cliente.fNacimiento).toLocaleDateString('es-ES') : 'N/A',
        cliente.genero || 'N/A'
      ]);

      // Crear tabla
      autoTable(doc, {
        head: headers,
        body: data,
        startY: 50,
        styles: {
          fontSize: 8,
          cellPadding: 3,
          overflow: 'linebreak'
        },
        headStyles: {
          fillColor: [52, 58, 64],
          textColor: 255,
          fontStyle: 'bold',
          fontSize: 9
        },
        alternateRowStyles: {
          fillColor: [248, 249, 250]
        },
        columnStyles: {
          0: { cellWidth: 10, halign: 'center' }, // #
          1: { cellWidth: 20, halign: 'center' }, // DNI
          2: { cellWidth: 25 }, // Nombres
          3: { cellWidth: 25 }, // Apellidos
          4: { cellWidth: 35 }, // Email
          5: { cellWidth: 20, halign: 'center' }, // País
          6: { cellWidth: 20, halign: 'center' }, // Teléfono
          7: { cellWidth: 25, halign: 'center' }, // F. Nacimiento
          8: { cellWidth: 15, halign: 'center' } // Género
        },
        margin: { top: 10, right: 10, bottom: 10, left: 10 },
        didDrawPage: (data) => {
          // Pie de página
          const pageHeight = doc.internal.pageSize.height;
          doc.setFontSize(8);
          doc.setFont('helvetica', 'italic');
          doc.text('WebTienda - Sistema de Gestión de Clientes', 105, pageHeight - 10, { align: 'center' });
        }
      });

      // Descargar el PDF
      const nombreArchivo = `clientes_${new Date().toISOString().split('T')[0]}.pdf`;
      doc.save(nombreArchivo);

      // Mostrar mensaje de éxito
      iziToast.success({
        title: 'Éxito',
        message: `PDF exportado correctamente: ${nombreArchivo}`,
        position: 'topRight',
        timeout: 4000
      });

    } catch (error) {
      console.error('Error al exportar PDF:');
      iziToast.error({
        title: 'Error',
        message: 'Error al generar el archivo PDF',
        position: 'topRight'
      });
    } finally {
      this.exportandoPDF = false;
    }
  }

  async exportarExcel(): Promise<void> {
    if (this.clientes.length === 0) {
      iziToast.warning({
        title: 'Advertencia',
        message: 'No hay clientes para exportar',
        position: 'topRight'
      });
      return;
    }

    this.exportandoExcel = true;

    try {
      // Preparar datos para Excel
      const datosExcel = this.clientes.map((cliente, index) => ({
        'N°': index + 1,
        'DNI': cliente.dni || 'N/A',
        'Nombres': cliente.nombres || 'N/A',
        'Apellidos': cliente.apellidos || 'N/A',
        'Email': cliente.email || 'N/A',
        'País': cliente.pais || 'N/A',
        'Teléfono': cliente.telefono || 'N/A',
        'Fecha Nacimiento': cliente.fNacimiento ? new Date(cliente.fNacimiento).toLocaleDateString('es-ES') : 'N/A',
        'Género': cliente.genero || 'N/A',
        'Fecha Registro': cliente.fecha_creacion ? new Date(cliente.fecha_creacion).toLocaleDateString('es-ES') : 'N/A'
      }));

      // Crear libro de trabajo
      const XLSX = await import('xlsx');
      const libro = XLSX.utils.book_new();
      
      // Crear hoja de datos
      const hoja = XLSX.utils.json_to_sheet(datosExcel);

      // Configurar anchos de columna
      const anchosColumna = [
        { wch: 5 },  // N°
        { wch: 12 }, // DNI
        { wch: 20 }, // Nombres
        { wch: 20 }, // Apellidos
        { wch: 30 }, // Email
        { wch: 15 }, // País
        { wch: 15 }, // Teléfono
        { wch: 18 }, // Fecha Nacimiento
        { wch: 12 }, // Género
        { wch: 18 }  // Fecha Registro
      ];
      hoja['!cols'] = anchosColumna;

      // Agregar información de metadatos
      const infoHoja = XLSX.utils.json_to_sheet([
        { 'REPORTE DE CLIENTES': '' },
        { 'Fecha de generación': new Date().toLocaleDateString('es-ES') },
        { 'Total de registros': this.clientes.length },
        { '': '' } // Fila vacía
      ], { skipHeader: true });

      // Agregar hojas al libro
      XLSX.utils.book_append_sheet(libro, hoja, 'Clientes');
      XLSX.utils.book_append_sheet(libro, infoHoja, 'Información');

      // Generar y descargar archivo
      const nombreArchivo = `clientes_${new Date().toISOString().split('T')[0]}.xlsx`;
      XLSX.writeFile(libro, nombreArchivo);

      // Mostrar mensaje de éxito
      iziToast.success({
        title: 'Éxito',
        message: `Excel exportado correctamente: ${nombreArchivo}`,
        position: 'topRight',
        timeout: 4000
      });

    } catch (error) {
      console.error('Error al exportar Excel:');
      iziToast.error({
        title: 'Error',
        message: 'Error al generar el archivo Excel',
        position: 'topRight'
      });
    } finally {
      this.exportandoExcel = false;
    }
  }

  exportarDatosFiltrados(formato: 'pdf' | 'excel'): void {
    const clientesFiltrados = this.obtenerClientesFiltrados();
    
    if (clientesFiltrados.length === 0) {
      iziToast.warning({
        title: 'Advertencia',
        message: 'No hay clientes que coincidan con los filtros aplicados',
        position: 'topRight'
      });
      return;
    }

    // Temporalmente reemplazar la lista completa con los filtrados
    const clientesOriginales = [...this.clientes];
    this.clientes = clientesFiltrados;

    // Exportar según el formato
    if (formato === 'pdf') {
      this.exportarPDF();
    } else {
      this.exportarExcel();
    }

    // Restaurar la lista original
    setTimeout(() => {
      this.clientes = clientesOriginales;
    }, 1000);
  }

  // Obtener clientes filtrados actual
  private obtenerClientesFiltrados(): any[] {
    return this.clientes.filter(cliente => {
      let coincideApellidos = true;
      let coincideCorreo = true;

      if (this.filtro_apellidos) {
        coincideApellidos = cliente.apellidos?.toLowerCase().includes(this.filtro_apellidos.toLowerCase()) || false;
      }

      if (this.filtro_correo) {
        coincideCorreo = cliente.email?.toLowerCase().includes(this.filtro_correo.toLowerCase()) || false;
      }

      return coincideApellidos && coincideCorreo;
    });
  }

  // ======================== ESTADÍSTICAS RÁPIDAS ========================
  obtenerEstadisticas() {
    const total = this.clientes.length;
    const hombres = this.clientes.filter(c => c.genero === 'Masculino').length;
    const mujeres = this.clientes.filter(c => c.genero === 'Femenino').length;
    const conTelefono = this.clientes.filter(c => c.telefono && c.telefono.trim() !== '').length;
    
    return {
      total,
      hombres,
      mujeres,
      conTelefono,
      sinTelefono: total - conTelefono
    };
  }
}
