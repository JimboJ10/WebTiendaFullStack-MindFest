import { sessionMarker } from '../../../auth.interceptor';
import { Component, OnInit, ElementRef } from '@angular/core';
import { ProveedorService } from '../../../services/proveedor.service';
declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-index-proveedor',
  templateUrl: './index-proveedor.component.html',
  styleUrls: ['./index-proveedor.component.css']
})
export class IndexProveedorComponent implements OnInit {

  public token;
  public proveedores: Array<any> = [];
  public proveedoresFiltrados: Array<any> = [];
  public filtro = '';
  public estadoFiltro = '';
  public page = 1;
  public pageSize = 10;
  public load_data = true;
  exportandoPDF = false;
  exportandoExcel = false;

  constructor(
    private _proveedorService: ProveedorService,
    private elementRef: ElementRef
  ) {
    this.token = sessionMarker();
  }

  ngOnInit(): void {
    this.init_Data();
  }

  init_Data() {
    this._proveedorService.listar_proveedores('', '', this.token).subscribe(
      response => {
        this.proveedores = response;
        this.proveedoresFiltrados = response;
        this.load_data = false;
      },
      error => {

        this.load_data = false;
      }
    );
  }

  filtrar() {
    if (this.filtro) {
      this.proveedoresFiltrados = this.proveedores.filter(proveedor => {
        return proveedor.nombre.toLowerCase().includes(this.filtro.toLowerCase()) ||
               proveedor.email.toLowerCase().includes(this.filtro.toLowerCase()) ||
               proveedor.contacto.toLowerCase().includes(this.filtro.toLowerCase());
      });
    } else {
      this.proveedoresFiltrados = this.proveedores;
    }

    if (this.estadoFiltro) {
      this.proveedoresFiltrados = this.proveedoresFiltrados.filter(proveedor => {
        return proveedor.estado === this.estadoFiltro;
      });
    }
  }

  resetear() {
    this.filtro = '';
    this.estadoFiltro = '';
    this.proveedoresFiltrados = this.proveedores;
  }

  eliminar(id: any) {
    this.load_data = true;
    this._proveedorService.eliminar_proveedor(id, this.token).subscribe(
      response => {
        iziToast.success({
          title: 'Éxito',
          message: response.message,
          position: 'topRight'
        });
        
        const modal = this.elementRef.nativeElement.querySelector('#delete-' + id);
        if (modal) {
          modal.style.display = 'none';
          modal.classList.remove('show');
          
          // Remover backdrop
          const backdrop = document.querySelector('.modal-backdrop');
          if (backdrop) {
            backdrop.remove();
          }
          
          // Remover clase del body
          document.body.classList.remove('modal-open');
          document.body.style.paddingRight = '';
        }
        
        this.init_Data();
      },
      error => {

        this.load_data = false;
        iziToast.error({
          title: 'Error',
          message: 'Error al eliminar el proveedor',
          position: 'topRight'
        });
      }
    );
  }

  async exportarPDF(): Promise<void> {
    if (this.proveedores.length === 0) {
      iziToast.warning({
        title: 'Advertencia',
        message: 'No hay proveedores para exportar',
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
      const doc = new jsPDF('landscape');
      
      // Configurar título
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.text('DIRECTORIO DE PROVEEDORES', 148, 20, { align: 'center' });
      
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
      doc.text(`Generado el: ${fechaActual}`, 148, 30, { align: 'center' });
      
      // Información básica
      doc.setFontSize(10);
      doc.text(`Total de proveedores: ${this.proveedores.length}`, 20, 40);
      const activos = this.proveedores.filter(p => p.estado === 'Activo').length;
      const inactivos = this.proveedores.length - activos;
      doc.text(`Activos: ${activos} | Inactivos: ${inactivos}`, 20, 46);
      
      // Preparar datos para la tabla
      const headers = [
        ['#', 'Nombre', 'Contacto', 'Email', 'Teléfono', 'Ciudad', 'Estado', 'Fecha Registro']
      ];
      
      const data = this.proveedores.map((proveedor, index) => [
        (index + 1).toString(),
        proveedor.nombre || 'N/A', // Sin truncar
        proveedor.contacto || 'N/A',
        proveedor.email || 'N/A',
        proveedor.telefono || 'N/A',
        proveedor.ciudad || 'N/A',
        proveedor.estado || 'N/A',
        proveedor.fecha_registro ? new Date(proveedor.fecha_registro).toLocaleDateString('es-ES') : 'N/A'
      ]);

      // Crear tabla
      autoTable(doc, {
        head: headers,
        body: data,
        startY: 55,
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
          0: { cellWidth: 15, halign: 'center' }, // #
          1: { 
            cellWidth: 50, // Nombre - sin truncar
            overflow: 'linebreak',
            cellPadding: 4
          },
          2: { cellWidth: 35 }, // Contacto
          3: { cellWidth: 45 }, // Email
          4: { cellWidth: 30, halign: 'center' }, // Teléfono
          5: { cellWidth: 30, halign: 'center' }, // Ciudad
          6: { cellWidth: 20, halign: 'center' }, // Estado
          7: { cellWidth: 30, halign: 'center' } // Fecha
        },
        margin: { top: 10, right: 10, bottom: 10, left: 10 },
        didDrawPage: (data) => {
          // Pie de página
          const pageHeight = doc.internal.pageSize.height;
          doc.setFontSize(8);
          doc.setFont('helvetica', 'italic');
          doc.text('WebTienda - Directorio de Proveedores', 148, pageHeight - 10, { align: 'center' });
        }
      });

      // Descargar el PDF
      const nombreArchivo = `proveedores_${new Date().toISOString().split('T')[0]}.pdf`;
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
    if (this.proveedores.length === 0) {
      iziToast.warning({
        title: 'Advertencia',
        message: 'No hay proveedores para exportar',
        position: 'topRight'
      });
      return;
    }

    this.exportandoExcel = true;

    try {
      // Preparar datos para Excel
      const datosExcelCompletos = this.proveedores.map((proveedor, index) => ({
        'N°': index + 1,
        'Nombre': proveedor.nombre || 'N/A',
        'Contacto': proveedor.contacto || 'N/A',
        'Email': proveedor.email || 'N/A',
        'Teléfono': proveedor.telefono || 'N/A',
        'Dirección': proveedor.direccion || 'N/A',
        'Ciudad': proveedor.ciudad || 'N/A',
        'País': proveedor.pais || 'N/A',
        'Código Postal': proveedor.codigo_postal || 'N/A',
        'Estado': proveedor.estado || 'N/A',
        'Descripción': proveedor.descripcion || 'N/A',
        'Sitio Web': proveedor.sitio_web || 'N/A',
        'Fecha Registro': proveedor.fecha_registro ? new Date(proveedor.fecha_registro).toLocaleDateString('es-ES') : 'N/A',
        'ID Proveedor': proveedor.proveedorid || 'N/A'
      }));

      // Crear libro de trabajo
      const XLSX = await import('xlsx');
      const libro = XLSX.utils.book_new();
      
      // Crear hoja principal de proveedores
      const hojaProveedores = XLSX.utils.json_to_sheet(datosExcelCompletos);

      // Configurar anchos de columna
      const anchosColumna = [
        { wch: 5 },  // N°
        { wch: 25 }, // Nombre
        { wch: 20 }, // Contacto
        { wch: 30 }, // Email
        { wch: 15 }, // Teléfono
        { wch: 35 }, // Dirección
        { wch: 20 }, // Ciudad
        { wch: 15 }, // País
        { wch: 12 }, // Código Postal
        { wch: 12 }, // Estado
        { wch: 40 }, // Descripción
        { wch: 25 }, // Sitio Web
        { wch: 18 }, // Fecha Registro
        { wch: 15 }  // ID Proveedor
      ];
      hojaProveedores['!cols'] = anchosColumna;

      // Crear hoja de contactos (solo proveedores con teléfono o email)
      const proveedoresConContacto = this.proveedores.filter(p => p.telefono || p.email);
      const datosContactos = proveedoresConContacto.map((proveedor, index) => ({
        'N°': index + 1,
        'Nombre': proveedor.nombre || 'N/A',
        'Contacto': proveedor.contacto || 'N/A',
        'Teléfono': proveedor.telefono || 'N/A',
        'Email': proveedor.email || 'N/A',
        'Ciudad': proveedor.ciudad || 'N/A',
        'Estado': proveedor.estado || 'N/A'
      }));

      const hojaContactos = XLSX.utils.json_to_sheet(datosContactos);
      hojaContactos['!cols'] = [
        { wch: 5 },  // N°
        { wch: 25 }, // Nombre
        { wch: 20 }, // Contacto
        { wch: 15 }, // Teléfono
        { wch: 30 }, // Email
        { wch: 20 }, // Ciudad
        { wch: 12 }  // Estado
      ];

      // Crear hoja de información
      const datosInformacion = [
        { 'REPORTE DE PROVEEDORES': '' },
        { 'Fecha de generación': new Date().toLocaleDateString('es-ES') },
        { 'Total de registros': this.proveedores.length },
        { 'Proveedores activos': this.proveedores.filter(p => p.estado === 'Activo').length },
        { 'Proveedores inactivos': this.proveedores.filter(p => p.estado === 'Inactivo').length },
        { 'Proveedores con contacto': proveedoresConContacto.length },
        { '': '' }
      ];

      const hojaInformacion = XLSX.utils.json_to_sheet(datosInformacion, { skipHeader: true });

      // Agregar hojas al libro
      XLSX.utils.book_append_sheet(libro, hojaProveedores, 'Proveedores Completo');
      XLSX.utils.book_append_sheet(libro, hojaContactos, 'Directorio Contactos');
      XLSX.utils.book_append_sheet(libro, hojaInformacion, 'Información');

      // Generar y descargar archivo
      const nombreArchivo = `proveedores_${new Date().toISOString().split('T')[0]}.xlsx`;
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
    if (this.proveedoresFiltrados.length === 0) {
      iziToast.warning({
        title: 'Advertencia',
        message: 'No hay proveedores que coincidan con los filtros aplicados',
        position: 'topRight'
      });
      return;
    }

    // Temporalmente reemplazar la lista completa con los filtrados
    const proveedoresOriginales = [...this.proveedores];
    this.proveedores = this.proveedoresFiltrados;

    // Exportar según el formato
    if (formato === 'pdf') {
      this.exportarPDF();
    } else {
      this.exportarExcel();
    }

    // Restaurar la lista original
    setTimeout(() => {
      this.proveedores = proveedoresOriginales;
    }, 1000);
  }
}