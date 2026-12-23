import { Component, OnInit } from '@angular/core';
import { ProductoService } from '../../../services/producto.service';
import { GLOBAL } from '../../../services/GLOBAL';

declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-index-producto',
  templateUrl: './index-producto.component.html',
  styleUrls: ['./index-producto.component.css']
})
export class IndexProductoComponent implements OnInit {

  filtro = '';
  page = 1;
  pageSize = 5;
  productos: Array<any> = [];
  productosFiltrados: Array<any> = [];
  url: string;
  exportandoPDF = false;
  exportandoExcel = false;


  constructor(private _productoService: ProductoService,) {
    this.url = GLOBAL.url;
  }

  ngOnInit(): void {
    this.cargarProductos();
    this.mostrarMensaje();
  }

  cargarProductos(): void {
    this._productoService.listarProductos().subscribe(
      response => {
        this.productos = response;
        this.productosFiltrados = this.productos;
      },
      error => {
        console.error('Error en index-producto');
        iziToast.show({
          title: 'ERROR',
          titleColor: '#FF0000',
          class: 'text-danger',
          position: 'topRight',
          message: 'Error al cargar los productos.'
        });
      }
    );
  }

  filtrar() {
    if (this.filtro) {
      this.productosFiltrados = this.productos.filter(item => item.titulo.toLowerCase().includes(this.filtro.toLowerCase()));
    } else {
      this.productosFiltrados = this.productos;
    }
  }

  resetear() {
    this.filtro = '';
    this.productosFiltrados = this.productos;
  }

  onImageError(event: any) {
    console.error('Image not found:');
  }

  eliminar(id: any) {
    iziToast.question({
        timeout: 20000,
        close: false,
        overlay: true,
        displayMode: 'once',
        id: 'question',
        zindex: 999,
        title: 'Confirmar eliminación',
        message: '¿Está seguro de eliminar este producto? Esta acción eliminará también el inventario y reseñas relacionadas.',
        position: 'center',
        buttons: [
            ['<button><b>SÍ, ELIMINAR</b></button>', (instance: any, toast: any) => {
                instance.hide({ transitionOut: 'fadeOut' }, toast, 'button');
                this.confirmarEliminacion(id);
            }, true],
            ['<button>CANCELAR</button>', (instance: any, toast: any) => {
                instance.hide({ transitionOut: 'fadeOut' }, toast, 'button');
            }],
        ]
    });
  }

  confirmarEliminacion(id: any) {
    // Mostrar loading
    iziToast.info({
        title: 'Procesando...',
        message: 'Eliminando producto y datos relacionados',
        position: 'topRight',
        timeout: false,
        close: false
    });

    this._productoService.eliminarProducto(id).subscribe(
        response => {
            // Cerrar loading
            iziToast.destroy();
            
            iziToast.success({
                title: 'ÉXITO',
                message: response.message || 'Producto eliminado correctamente',
                position: 'topRight',
                timeout: 3000
            });
            
            // Recargar la lista sin refrescar toda la página
            this.cargarProductos();
        },
        error => {
            // Cerrar loading
            iziToast.destroy();
            
            console.error('Error al eliminar:');
            
            let mensajeError = 'Error al eliminar el producto';
            
            if (error.error && error.error.error) {
                mensajeError = error.error.error;
            } else if (error.status === 400) {
                mensajeError = 'No se puede eliminar: el producto tiene datos relacionados';
            } else if (error.status === 404) {
                mensajeError = 'Producto no encontrado';
            } else if (error.status === 500) {
                mensajeError = 'Error interno del servidor. Contacte al administrador.';
            }
            
            iziToast.error({
                title: 'ERROR',
                message: mensajeError,
                position: 'topRight',
                timeout: 5000
            });
        }
    );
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

  async exportarPDF(): Promise<void> {
    if (this.productos.length === 0) {
      iziToast.warning({
        title: 'Advertencia',
        message: 'No hay productos para exportar',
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
      const doc = new jsPDF('landscape'); // Horizontal para más columnas
      
      // Configurar título
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.text('CATÁLOGO DE PRODUCTOS', 148, 20, { align: 'center' });
      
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
      
      // Información adicional
      doc.setFontSize(10);
      const estadisticas = this.obtenerEstadisticas();
      doc.text(`Total de productos: ${estadisticas.total}`, 20, 40);
      doc.text(`Stock total: ${estadisticas.stockTotal} unidades`, 20, 46);
      doc.text(`Valor total inventario: $${estadisticas.valorTotal.toFixed(2)}`, 20, 52);
      
      // Preparar datos para la tabla
      const headers = [
        ['#', 'Título', 'Categoría', 'Stock', 'Precio', 'Valor Total', 'Estado']
      ];
      
      const data = this.productos.map((producto, index) => {
        // 🔧 SOLUCIÓN: Convertir a números de forma segura
        const precio = parseFloat(producto.precio) || 0;
        const stock = parseInt(producto.stock) || 0;
        const valorTotal = precio * stock;

        return [
          (index + 1).toString(),
          producto.titulo || 'N/A', // 🔥 SIN TRUNCAR - Título completo
          producto.categoria || 'N/A',
          stock.toString(),
          `$${precio.toFixed(2)}`,
          `$${valorTotal.toFixed(2)}`,
          stock > 0 ? 'En Stock' : 'Sin Stock'
        ];
      });

      // Crear tabla
      autoTable(doc, {
        head: headers,
        body: data,
        startY: 60,
        styles: {
          fontSize: 8,
          cellPadding: 3,
          overflow: 'linebreak' // 🔥 IMPORTANTE: Permite que el texto se divida en múltiples líneas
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
            cellWidth: 80, // 🔥 AUMENTAR ancho para títulos completos
            overflow: 'linebreak',
            cellPadding: 4
          }, // Título
          2: { cellWidth: 30, halign: 'center' }, // Categoría
          3: { cellWidth: 20, halign: 'center' }, // Stock
          4: { cellWidth: 25, halign: 'right' }, // Precio
          5: { cellWidth: 30, halign: 'right' }, // Valor Total
          6: { cellWidth: 25, halign: 'center' } // Estado
        },
        margin: { top: 10, right: 10, bottom: 10, left: 10 },
        didDrawPage: (data) => {
          // Pie de página
          const pageHeight = doc.internal.pageSize.height;
          doc.setFontSize(8);
          doc.setFont('helvetica', 'italic');
          doc.text('MindFest - Sistema de Gestión de Productos', 148, pageHeight - 10, { align: 'center' });
        }
      });

      // Descargar el PDF
      const nombreArchivo = `productos_${new Date().toISOString().split('T')[0]}.pdf`;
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
    if (this.productos.length === 0) {
      iziToast.warning({
        title: 'Advertencia',
        message: 'No hay productos para exportar',
        position: 'topRight'
      });
      return;
    }

    this.exportandoExcel = true;

    try {
      // Preparar datos para Excel
      const datosExcel = this.productos.map((producto, index) => {
        // 🔧 SOLUCIÓN: Convertir a números de forma segura
        const precio = parseFloat(producto.precio) || 0;
        const stock = parseInt(producto.stock) || 0;
        const valorTotal = precio * stock;

        return {
          'N°': index + 1,
          'Título': producto.titulo || 'N/A',
          'Categoría': producto.categoria || 'N/A',
          'Proveedor': producto.proveedor || 'N/A',
          'Stock': stock,
          'Precio': precio,
          'Valor Total': valorTotal,
          'Descripción': producto.descripcion || 'N/A',
          'Estado': stock > 0 ? 'En Stock' : 'Sin Stock',
          'Stock Crítico': stock <= 5 ? 'SÍ' : 'NO',
          'Fecha Creación': producto.fechaCreacion ? new Date(producto.fechaCreacion).toLocaleDateString('es-ES') : 'N/A'
        };
      });

      // Crear libro de trabajo
      const XLSX = await import('xlsx');
      const libro = XLSX.utils.book_new();
      
      // Crear hoja de productos
      const hojaProductos = XLSX.utils.json_to_sheet(datosExcel);

      // Configurar anchos de columna
      const anchosColumna = [
        { wch: 5 },  // N°
        { wch: 30 }, // Título
        { wch: 20 }, // Categoría
        { wch: 20 }, // Proveedor
        { wch: 10 }, // Stock
        { wch: 12 }, // Precio
        { wch: 15 }, // Valor Total
        { wch: 40 }, // Descripción
        { wch: 12 }, // Estado
        { wch: 15 }, // Stock Crítico
        { wch: 18 }  // Fecha Creación
      ];
      hojaProductos['!cols'] = anchosColumna;

      // Crear hoja de estadísticas
      const estadisticas = this.obtenerEstadisticas();
      const datosEstadisticas = [
        { 'Métrica': 'Total de Productos', 'Valor': estadisticas.total },
        { 'Métrica': 'Productos en Stock', 'Valor': estadisticas.conStock },
        { 'Métrica': 'Productos sin Stock', 'Valor': estadisticas.sinStock },
        { 'Métrica': 'Stock Crítico (≤5)', 'Valor': estadisticas.stockCritico },
        { 'Métrica': 'Stock Total (unidades)', 'Valor': estadisticas.stockTotal },
        { 'Métrica': 'Valor Total Inventario', 'Valor': `$${estadisticas.valorTotal.toFixed(2)}` },
        { 'Métrica': 'Precio Promedio', 'Valor': `$${estadisticas.precioPromedio.toFixed(2)}` },
        { 'Métrica': 'Fecha de Reporte', 'Valor': new Date().toLocaleDateString('es-ES') }
      ];

      const hojaEstadisticas = XLSX.utils.json_to_sheet(datosEstadisticas);
      hojaEstadisticas['!cols'] = [{ wch: 25 }, { wch: 20 }];

      // Crear hoja de productos por categoría
      const productosPorCategoria = this.agruparPorCategoria();
      const hojaResumen = XLSX.utils.json_to_sheet(productosPorCategoria);
      hojaResumen['!cols'] = [{ wch: 20 }, { wch: 15 }, { wch: 20 }, { wch: 20 }];

      // Agregar hojas al libro
      XLSX.utils.book_append_sheet(libro, hojaProductos, 'Productos');
      XLSX.utils.book_append_sheet(libro, hojaEstadisticas, 'Estadísticas');
      XLSX.utils.book_append_sheet(libro, hojaResumen, 'Resumen por Categoría');

      // Generar y descargar archivo
      const nombreArchivo = `productos_${new Date().toISOString().split('T')[0]}.xlsx`;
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

  // 📈 EXPORTAR DATOS FILTRADOS
  exportarDatosFiltrados(formato: 'pdf' | 'excel'): void {
    if (this.productosFiltrados.length === 0) {
      iziToast.warning({
        title: 'Advertencia',
        message: 'No hay productos que coincidan con el filtro aplicado',
        position: 'topRight'
      });
      return;
    }

    // Temporalmente reemplazar la lista completa con los filtrados
    const productosOriginales = [...this.productos];
    this.productos = this.productosFiltrados;

    // Exportar según el formato
    if (formato === 'pdf') {
      this.exportarPDF();
    } else {
      this.exportarExcel();
    }

    // Restaurar la lista original
    setTimeout(() => {
      this.productos = productosOriginales;
    }, 1000);
  }

  // ======================== MÉTODOS AUXILIARES ========================

  // Obtener estadísticas de productos
  obtenerEstadisticas() {
    const total = this.productos.length;
    
    // 🔧 SOLUCIÓN: Convertir a números de forma segura
    const conStock = this.productos.filter(p => (parseInt(p.stock) || 0) > 0).length;
    const sinStock = total - conStock;
    const stockCritico = this.productos.filter(p => {
      const stock = parseInt(p.stock) || 0;
      return stock <= 5 && stock > 0;
    }).length;
    
    const stockTotal = this.productos.reduce((sum, p) => sum + (parseInt(p.stock) || 0), 0);
    const valorTotal = this.productos.reduce((sum, p) => {
      const precio = parseFloat(p.precio) || 0;
      const stock = parseInt(p.stock) || 0;
      return sum + (precio * stock);
    }, 0);
    
    const precioPromedio = total > 0 ? 
      this.productos.reduce((sum, p) => sum + (parseFloat(p.precio) || 0), 0) / total : 0;
    
    return {
      total,
      conStock,
      sinStock,
      stockCritico,
      stockTotal,
      valorTotal,
      precioPromedio
    };
  }

  // Agrupar productos por categoría
  agruparPorCategoria() {
    const categorias: any = {};
    
    this.productos.forEach(producto => {
      const categoria = producto.categoria || 'Sin Categoría';
      if (!categorias[categoria]) {
        categorias[categoria] = {
          cantidad: 0,
          stockTotal: 0,
          valorTotal: 0
        };
      }
      
      categorias[categoria].cantidad++;
      
      // 🔧 SOLUCIÓN: Convertir a números de forma segura
      const stock = parseInt(producto.stock) || 0;
      const precio = parseFloat(producto.precio) || 0;
      
      categorias[categoria].stockTotal += stock;
      categorias[categoria].valorTotal += precio * stock;
    });

    return Object.keys(categorias).map(categoria => ({
      'Categoría': categoria,
      'Productos': categorias[categoria].cantidad,
      'Stock Total': categorias[categoria].stockTotal,
      'Valor Total': `$${categorias[categoria].valorTotal.toFixed(2)}`
    }));
  }

}