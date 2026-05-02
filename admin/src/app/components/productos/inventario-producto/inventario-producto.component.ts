import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ProductoService } from '../../../services/producto.service';
import Swal from 'sweetalert2';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

declare var iziToast: any;

@Component({
  selector: 'app-inventario-producto',
  templateUrl: './inventario-producto.component.html',
  styleUrl: './inventario-producto.component.css'
})
export class InventarioProductoComponent implements OnInit{

  productoid: any;
  producto: any = {};
  inventarios: Array<any> = [];
  inventario: any = {
    cantidad: '',
    proveedor: ''
  };
  proveedores: Array<any> = [];
  loadingData = false;
  loadingProveedores = false;
  exportandoPDF = false;
  exportandoExcel = false;

  constructor(
    private _route: ActivatedRoute,
    private _productoService: ProductoService,
    private _router: Router,
  ) {}

  ngOnInit(): void {
    this._route.params.subscribe(
      params => {
        this.productoid = params['id'];
        console.log('🎯 Producto ID:', this.productoid);
        this.cargarDatos();
      }
    );
  }

  // 🆕 Métodos para cálculos del template
  obtenerTotalProveedores(): number {
    return this.inventarios.length;
  }

  obtenerStockTotal(): number {
    return this.inventarios.reduce((sum, item) => sum + parseInt(item.cantidad || 0), 0);
  }

  obtenerProveedoresActivos(): number {
    return this.inventarios.filter(item => item.estado_proveedor === 'Activo').length;
  }

  obtenerDistribucionPromedio(): string {
    if (this.inventarios.length === 0) return '0.0';
    
    const promedio = this.inventarios.reduce((sum, item) => {
      return sum + parseFloat(item.porcentaje_stock || 0);
    }, 0) / this.inventarios.length;
    
    return promedio.toFixed(1);
  }

  cargarDatos(): void {
    this.loadingData = true;
    
    Promise.all([
      this.cargarInventario(),
      this.cargarProveedores()
    ]).then(() => {
      this.loadingData = false;
      this.mostrarMensaje();
    }).catch(error => {
      console.error('Error al cargar datos:', error);
      this.loadingData = false;
      iziToast.error({
        title: 'Error',
        message: 'Error al cargar los datos del inventario',
        position: 'topRight'
      });
    });
  }

  cargarProveedores(): Promise<any> {
    return new Promise((resolve, reject) => {
      this.loadingProveedores = true;
      this._productoService.obtenerProveedoresActivos().subscribe(
        response => {
          this.proveedores = response;
          this.loadingProveedores = false;
          console.log('✅ Proveedores cargados:', this.proveedores.length);
          resolve(response);
        },
        error => {
          this.loadingProveedores = false;
          console.error('❌ Error al cargar proveedores:', error);
          reject(error);
        }
      );
    });
  }

  cargarInventario(): Promise<any> {
    return new Promise((resolve, reject) => {
      this._productoService.listarInventarioProducto(this.productoid).subscribe(
        response => {
          this.inventarios = response;
          
          // Obtener información del producto del primer registro
          if (response.length > 0) {
            this.producto = {
              titulo: response[0].nombreproducto,
              productoid: response[0].productoid
            };
          } else {
            // Si no hay inventario, intentar obtener la información del producto
            this.obtenerInformacionProducto();
          }
          
          console.log('✅ Inventario cargado:', this.inventarios);
          resolve(response);
        },
        error => {
          console.error('❌ Error al cargar inventario:', error);
          reject(error);
        }
      );
    });
  }

  // 🆕 Método para obtener información del producto cuando no hay inventario
  obtenerInformacionProducto(): void {
    this._productoService.obtenerProducto(this.productoid).subscribe(
      response => {
        this.producto = {
          titulo: response.titulo,
          productoid: response.productoid
        };
      },
      error => {
        console.error('Error al obtener información del producto:', error);
        this.producto = {
          titulo: 'Producto desconocido',
          productoid: this.productoid
        };
      }
    );
  }

  registro_inventario(inventarioForm: any) {
    if (inventarioForm.valid) {
      if (!this.inventario.proveedor) {
        iziToast.error({
          title: 'Error',
          message: 'Debe seleccionar un proveedor',
          position: 'topRight'
        });
        return;
      }

      if (!this.inventario.cantidad || this.inventario.cantidad <= 0) {
        iziToast.error({
          title: 'Error',
          message: 'La cantidad debe ser mayor a 0',
          position: 'topRight'
        });
        return;
      }

      const datos = {
        productoid: this.productoid,
        cantidad: this.inventario.cantidad,
        proveedor: this.inventario.proveedor
      };

      console.log('📦 Registrando inventario:', datos);

      this._productoService.registrarInventarioProducto(datos).subscribe(
        response => {
          console.log('✅ Respuesta:', response);
          
          iziToast.success({
            title: 'Éxito',
            message: response.message || 'Inventario registrado correctamente',
            position: 'topRight'
          });

          // Limpiar formulario
          this.inventario = {
            cantidad: '',
            proveedor: ''
          };
          inventarioForm.resetForm();
          
          // Recargar inventario
          this.cargarInventario();
        },
        error => {
          console.error('❌ Error:', error);
          
          let mensaje = 'Error en el servidor';
          if (error.error && error.error.error) {
            mensaje = error.error.error;
          }
          
          iziToast.error({
            title: 'Error',
            message: mensaje,
            position: 'topRight'
          });
        }
      );
    } else {
      iziToast.warning({
        title: 'Advertencia',
        message: 'Complete todos los campos requeridos',
        position: 'topRight'
      });
    }
  }

  eliminar(inventarioid: any, proveedor: string, cantidad: number, event?: Event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }

  Swal.fire({
    title: '¿Estás seguro?',
    html: `
      <div class="text-left">
        <p><strong>Se eliminará el siguiente registro de inventario:</strong></p>
        <ul class="list-unstyled mt-3">
          <li><i class="fas fa-truck text-primary mr-2"></i><strong>Proveedor:</strong> ${proveedor}</li>
          <li><i class="fas fa-boxes text-warning mr-2"></i><strong>Cantidad:</strong> ${cantidad} unidades</li>
          <li><i class="fas fa-box text-info mr-2"></i><strong>Producto:</strong> ${this.producto.titulo}</li>
        </ul>
        <div class="alert alert-warning mt-3">
          <i class="fas fa-exclamation-triangle mr-2"></i>
          <small>Esta acción no se puede deshacer y actualizará el stock total del producto.</small>
        </div>
      </div>
    `,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#dc3545',
    cancelButtonColor: '#6c757d',
    confirmButtonText: '<i class="fas fa-trash mr-1"></i> Sí, eliminar',
    cancelButtonText: '<i class="fas fa-times mr-1"></i> Cancelar',
    buttonsStyling: true,
    customClass: {
      popup: 'swal-wide',
      confirmButton: 'btn btn-danger',
      cancelButton: 'btn btn-secondary'
    },
    showLoaderOnConfirm: true,
    preConfirm: () => {
      return this._productoService.eliminarInventarioProducto(inventarioid).toPromise()
        .then(response => {
          console.log('✅ Inventario eliminado:', response);
          return response;
        })
        .catch(error => {
          console.error('❌ Error al eliminar:', error);
          Swal.showValidationMessage(`Error: ${error.error?.error || 'No se pudo eliminar el registro'}`);
        });
    },
    allowOutsideClick: () => !Swal.isLoading()
  }).then((result) => {
    if (result.isConfirmed && result.value) {
      // Mostrar mensaje de éxito
      Swal.fire({
        title: '¡Eliminado!',
        html: `
          <div class="text-center">
            <i class="fas fa-check-circle text-success fa-3x mb-3"></i>
            <p>El registro de inventario ha sido eliminado correctamente.</p>
            <div class="alert alert-success">
              <small><strong>Proveedor:</strong> ${proveedor} | <strong>Cantidad:</strong> ${cantidad} unidades</small>
            </div>
          </div>
        `,
        icon: 'success',
        confirmButtonColor: '#28a745',
        confirmButtonText: 'Entendido',
        timer: 3000,
        timerProgressBar: true
      });

      // Recargar el inventario
      this.cargarInventario();

      // También mostrar notificación iziToast
      iziToast.success({
        title: 'Eliminado',
        message: `Inventario de ${proveedor} eliminado correctamente`,
        position: 'topRight'
      });

    } else if (result.dismiss === Swal.DismissReason.cancel) {
      // Mensaje de cancelación
      Swal.fire({
        title: 'Cancelado',
        text: 'El registro de inventario no fue eliminado.',
        icon: 'info',
        confirmButtonColor: '#007bff',
        timer: 2000,
        timerProgressBar: true
      });
    }
  });
}

  obtenerNombreProveedor(proveedorId: any): string {
    const proveedor = this.proveedores.find(p => p.proveedorid == proveedorId);
    return proveedor ? proveedor.nombre : 'Proveedor desconocido';
  }

  mostrarMensaje(): void {
    const mensaje = localStorage.getItem('mensaje');
    const mensajeTipo = localStorage.getItem('mensajeTipo');
    if (mensaje && mensajeTipo) {
      iziToast.show({
        title: mensajeTipo === 'success' ? 'SUCCESS' : 'ERROR',
        titleColor: mensajeTipo === 'success' ? '#1DC74C' : '#FF0000',
        class: mensajeTipo === 'success' ? 'text-success' : 'text-danger',
        position: 'topRight',
        message: mensaje
      });
      localStorage.removeItem('mensaje');
      localStorage.removeItem('mensajeTipo');
    }
  }

  exportarPDF(): void {
    if (this.inventarios.length === 0) {
      iziToast.warning({
        title: 'Advertencia',
        message: 'No hay registros de inventario para exportar',
        position: 'topRight'
      });
      return;
    }

    this.exportandoPDF = true;

    try {
      // Crear nuevo documento PDF
      const doc = new jsPDF('landscape');
      
      // Configurar título
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.text('REPORTE DE INVENTARIO', 148, 20, { align: 'center' });
      
      // Información del producto
      doc.setFontSize(14);
      doc.setFont('helvetica', 'normal');
      doc.text(`Producto: ${this.producto.titulo || 'N/A'}`, 148, 32, { align: 'center' });
      
      // Subtítulo con fecha
      doc.setFontSize(12);
      const fechaActual = new Date().toLocaleDateString('es-ES', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
      doc.text(`Generado el: ${fechaActual}`, 148, 42, { align: 'center' });
      
      // Información estadística
      doc.setFontSize(10);
      const estadisticas = this.obtenerEstadisticasCompletas();
      doc.text(`Total de proveedores: ${estadisticas.totalProveedores}`, 20, 52);
      doc.text(`Stock total: ${estadisticas.stockTotal} unidades`, 20, 58);
      doc.text(`Proveedores activos: ${estadisticas.proveedoresActivos}`, 20, 64);
      doc.text(`Distribución promedio: ${estadisticas.distribucionPromedio}%`, 20, 70);
      
      // Preparar datos para la tabla
      const headers = [
        ['#', 'Proveedor', 'Contacto', 'Teléfono', 'Email', 'Cantidad', '% Stock', 'Estado']
      ];
      
      const data = this.inventarios.map((item, index) => [
        (index + 1).toString(),
        item.proveedor || 'N/A', // Sin truncar
        item.contacto || 'N/A',
        item.telefono || 'N/A',
        item.email || 'N/A',
        (parseInt(item.cantidad) || 0).toString(),
        (parseFloat(item.porcentaje_stock) || 0).toFixed(1) + '%',
        item.estado_proveedor || 'N/A'
      ]);

      // Crear tabla
      autoTable(doc, {
        head: headers,
        body: data,
        startY: 80,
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
            cellWidth: 50, // Proveedor - sin truncar
            overflow: 'linebreak',
            cellPadding: 4
          },
          2: { cellWidth: 40 }, // Contacto
          3: { cellWidth: 30, halign: 'center' }, // Teléfono
          4: { cellWidth: 50 }, // Email
          5: { cellWidth: 25, halign: 'center' }, // Cantidad
          6: { cellWidth: 20, halign: 'center' }, // % Stock
          7: { cellWidth: 25, halign: 'center' } // Estado
        },
        margin: { top: 10, right: 10, bottom: 10, left: 10 },
        didDrawPage: (data) => {
          // Pie de página
          const pageHeight = doc.internal.pageSize.height;
          doc.setFontSize(8);
          doc.setFont('helvetica', 'italic');
          doc.text(`MindFest - Inventario: ${this.producto.titulo}`, 148, pageHeight - 10, { align: 'center' });
        }
      });

      // Descargar el PDF
      const nombreArchivo = `inventario_${this.producto.titulo?.replace(/[^a-zA-Z0-9]/g, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;
      doc.save(nombreArchivo);

      // Mostrar mensaje de éxito
      iziToast.success({
        title: 'Éxito',
        message: `PDF exportado correctamente: ${nombreArchivo}`,
        position: 'topRight',
        timeout: 4000
      });

    } catch (error) {
      console.error('Error al exportar PDF:', error);
      iziToast.error({
        title: 'Error',
        message: 'Error al generar el archivo PDF',
        position: 'topRight'
      });
    } finally {
      this.exportandoPDF = false;
    }
  }

  // 📊 EXPORTAR A EXCEL
  exportarExcel(): void {
    if (this.inventarios.length === 0) {
      iziToast.warning({
        title: 'Advertencia',
        message: 'No hay registros de inventario para exportar',
        position: 'topRight'
      });
      return;
    }

    this.exportandoExcel = true;

    try {
      // Preparar datos para Excel - Inventario detallado
      const datosInventario = this.inventarios.map((item, index) => ({
        'N°': index + 1,
        'Producto': this.producto.titulo || 'N/A',
        'ID Producto': this.producto.productoid || 'N/A',
        'Proveedor': item.proveedor || 'N/A',
        'Contacto': item.contacto || 'N/A',
        'Teléfono': item.telefono || 'N/A',
        'Email': item.email || 'N/A',
        'Cantidad': parseInt(item.cantidad) || 0,
        'Porcentaje Stock': parseFloat(item.porcentaje_stock) || 0,
        'Estado Proveedor': item.estado_proveedor || 'N/A',
        'ID Inventario': item.inventarioid || 'N/A'
      }));

      // Crear libro de trabajo
      const libro = XLSX.utils.book_new();
      
      // Crear hoja de inventario
      const hojaInventario = XLSX.utils.json_to_sheet(datosInventario);

      // Configurar anchos de columna
      const anchosColumna = [
        { wch: 5 },  // N°
        { wch: 30 }, // Producto
        { wch: 15 }, // ID Producto
        { wch: 25 }, // Proveedor
        { wch: 20 }, // Contacto
        { wch: 15 }, // Teléfono
        { wch: 30 }, // Email
        { wch: 12 }, // Cantidad
        { wch: 15 }, // Porcentaje Stock
        { wch: 18 }, // Estado Proveedor
        { wch: 15 }  // ID Inventario
      ];
      hojaInventario['!cols'] = anchosColumna;

      // Crear hoja de estadísticas
      const estadisticas = this.obtenerEstadisticasCompletas();
      const datosEstadisticas = [
        { 'Métrica': 'Producto', 'Valor': this.producto.titulo || 'N/A' },
        { 'Métrica': 'ID Producto', 'Valor': this.producto.productoid || 'N/A' },
        { 'Métrica': 'Total de Registros', 'Valor': estadisticas.totalRegistros },
        { 'Métrica': 'Total de Proveedores', 'Valor': estadisticas.totalProveedores },
        { 'Métrica': 'Proveedores Activos', 'Valor': estadisticas.proveedoresActivos },
        { 'Métrica': 'Proveedores Inactivos', 'Valor': estadisticas.proveedoresInactivos },
        { 'Métrica': 'Stock Total (unidades)', 'Valor': estadisticas.stockTotal },
        { 'Métrica': 'Stock Promedio por Proveedor', 'Valor': estadisticas.stockPromedio },
        { 'Métrica': 'Distribución Promedio (%)', 'Valor': `${estadisticas.distribucionPromedio}%` },
        { 'Métrica': 'Fecha de Reporte', 'Valor': new Date().toLocaleDateString('es-ES') }
      ];

      const hojaEstadisticas = XLSX.utils.json_to_sheet(datosEstadisticas);
      hojaEstadisticas['!cols'] = [{ wch: 25 }, { wch: 30 }];

      // Crear hoja de resumen por proveedor
      const resumenProveedores = this.agruparPorProveedor();
      const hojaResumen = XLSX.utils.json_to_sheet(resumenProveedores);
      hojaResumen['!cols'] = [{ wch: 25 }, { wch: 15 }, { wch: 15 }, { wch: 20 }, { wch: 15 }];

      // Crear hoja de contactos
      const datosContactos = this.inventarios
        .filter(item => item.telefono || item.email)
        .map((item, index) => ({
          'N°': index + 1,
          'Proveedor': item.proveedor || 'N/A',
          'Contacto': item.contacto || 'N/A',
          'Teléfono': item.telefono || 'N/A',
          'Email': item.email || 'N/A',
          'Estado': item.estado_proveedor || 'N/A'
        }));

      const hojaContactos = XLSX.utils.json_to_sheet(datosContactos);
      hojaContactos['!cols'] = [
        { wch: 5 },  // N°
        { wch: 25 }, // Proveedor
        { wch: 20 }, // Contacto
        { wch: 15 }, // Teléfono
        { wch: 30 }, // Email
        { wch: 15 }  // Estado
      ];

      // Agregar hojas al libro
      XLSX.utils.book_append_sheet(libro, hojaInventario, 'Inventario Detallado');
      XLSX.utils.book_append_sheet(libro, hojaEstadisticas, 'Estadísticas');
      XLSX.utils.book_append_sheet(libro, hojaResumen, 'Resumen por Proveedor');
      if (datosContactos.length > 0) {
        XLSX.utils.book_append_sheet(libro, hojaContactos, 'Contactos');
      }

      // Generar y descargar archivo
      const nombreArchivo = `inventario_${this.producto.titulo?.replace(/[^a-zA-Z0-9]/g, '_')}_${new Date().toISOString().split('T')[0]}.xlsx`;
      XLSX.writeFile(libro, nombreArchivo);

      // Mostrar mensaje de éxito
      iziToast.success({
        title: 'Éxito',
        message: `Excel exportado correctamente: ${nombreArchivo}`,
        position: 'topRight',
        timeout: 4000
      });

    } catch (error) {
      console.error('Error al exportar Excel:', error);
      iziToast.error({
        title: 'Error',
        message: 'Error al generar el archivo Excel',
        position: 'topRight'
      });
    } finally {
      this.exportandoExcel = false;
    }
  }

  // ======================== MÉTODOS AUXILIARES ========================

  // Obtener estadísticas completas
  obtenerEstadisticasCompletas() {
    const totalRegistros = this.inventarios.length;
    const totalProveedores = new Set(this.inventarios.map(item => item.proveedor)).size;
    const proveedoresActivos = this.inventarios.filter(item => item.estado_proveedor === 'Activo').length;
    const proveedoresInactivos = totalRegistros - proveedoresActivos;
    
    const stockTotal = this.inventarios.reduce((sum, item) => sum + (parseInt(item.cantidad) || 0), 0);
    const stockPromedio = totalRegistros > 0 ? Math.round(stockTotal / totalRegistros) : 0;
    
    const distribucionPromedio = totalRegistros > 0 ? 
      (this.inventarios.reduce((sum, item) => sum + (parseFloat(item.porcentaje_stock) || 0), 0) / totalRegistros).toFixed(1) : '0.0';
    
    return {
      totalRegistros,
      totalProveedores,
      proveedoresActivos,
      proveedoresInactivos,
      stockTotal,
      stockPromedio,
      distribucionPromedio
    };
  }

  // Agrupar por proveedor
  agruparPorProveedor() {
    const proveedores: any = {};
    
    this.inventarios.forEach(item => {
      const nombreProveedor = item.proveedor || 'Sin Proveedor';
      if (!proveedores[nombreProveedor]) {
        proveedores[nombreProveedor] = {
          registros: 0,
          stockTotal: 0,
          porcentajePromedio: 0,
          estado: item.estado_proveedor || 'N/A'
        };
      }
      
      proveedores[nombreProveedor].registros++;
      proveedores[nombreProveedor].stockTotal += parseInt(item.cantidad) || 0;
      proveedores[nombreProveedor].porcentajePromedio += parseFloat(item.porcentaje_stock) || 0;
    });

    return Object.keys(proveedores).map(proveedor => {
      const data = proveedores[proveedor];
      return {
        'Proveedor': proveedor,
        'Registros': data.registros,
        'Stock Total': data.stockTotal,
        '% Promedio': (data.porcentajePromedio / data.registros).toFixed(1) + '%',
        'Estado': data.estado
      };
    });
  }

}