import { Component, OnInit } from '@angular/core';
import { GLOBAL } from '../../../services/GLOBAL';
import { ActivatedRoute } from '@angular/router';
import { AdminService } from '../../../services/admin.service';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

declare var iziToast: any;

@Component({
  selector: 'app-detalle-ventas',
  templateUrl: './detalle-ventas.component.html',
  styleUrls: ['./detalle-ventas.component.css']
})
export class DetalleVentasComponent implements OnInit{
  
  ventaid: any;
  detalles: Array<any> = []; 
  url: string;
  load_data = true;
  orden: any = {};

  exportandoPDF = false;
  exportandoExcel = false;

  constructor(
    private _adminService: AdminService, 
    private _route: ActivatedRoute,
  ) {
    this.url = GLOBAL.url;
    this._route.params.subscribe(
      params => {
        this.ventaid = params['ventaid'];
      }
    );
  }

  ngOnInit(): void {
    this.obtenerDetallesOrden();
  }

  obtenerDetallesOrden(): void {
    this._adminService.obtenerDetallesVenta(this.ventaid).subscribe(
      response => {
        if (response && response.length > 0) {
          this.orden = response[0];
          this.detalles = response;
          
          // 🎯 Calcular totales para mostrar correctamente
          this.calcularTotales();
          
          this.load_data = false;
        }
      },
      error => {
        console.error('❌ Error al obtener los detalles de la venta', error);
        this.load_data = false;
        iziToast.error({
          title: 'Error',
          message: 'No se pudieron cargar los detalles de la venta',
          position: 'topRight'
        });
      }
    );
  }

  // 🎯 Método para calcular totales correctamente
  calcularTotales(): void {
    if (!this.detalles || this.detalles.length === 0) return;
    
    // Calcular subtotal de productos
    const subtotalProductos = this.detalles.reduce((sum, item) => 
      sum + parseFloat(item.subtotal_detalle || 0), 0
    );
    
    // Asegurar que los valores numéricos estén correctos
    this.orden.subtotal_productos = subtotalProductos;
    this.orden.descuento_promocion = parseFloat(this.orden.descuento_promocion) || 0;
    this.orden.envioprecio = parseFloat(this.orden.envioprecio) || 0;
    this.orden.total_final = parseFloat(this.orden.subtotal) || 0;
    this.orden.tiene_promocion = this.orden.descuento_promocion > 0;
    
    console.log('📊 Totales calculados:', {
      subtotal_productos: this.orden.subtotal_productos,
      descuento_promocion: this.orden.descuento_promocion,
      envioprecio: this.orden.envioprecio,
      total_final: this.orden.total_final,
      tiene_promocion: this.orden.tiene_promocion
    });
  }

  // 🎯 NUEVO: Método para enviar correo de confirmación
  enviarCorreoConfirmacion(): void {
    this._adminService.enviarCorreoCompra(this.ventaid).subscribe(
      response => {
        iziToast.success({
          title: '📧 Correo Enviado',
          message: 'El correo de confirmación ha sido enviado al cliente',
          position: 'topRight',
          timeout: 5000
        });
      },
      error => {
        console.error('Error al enviar correo:', error);
        iziToast.error({
          title: 'Error',
          message: 'No se pudo enviar el correo de confirmación',
          position: 'topRight'
        });
      }
    );
  }

  // ======================== EXPORTACIONES ========================

  exportarPDF(): void {
    if (this.detalles.length === 0) {
      iziToast.warning({
        title: 'Advertencia',
        message: 'No hay datos de la venta para exportar',
        position: 'topRight'
      });
      return;
    }

    this.exportandoPDF = true;

    try {
      // Crear nuevo documento PDF
      const doc = new jsPDF();
      
      // Configurar título
      doc.setFontSize(20);
      doc.setFont('helvetica', 'bold');
      doc.text('FACTURA DE VENTA', 105, 20, { align: 'center' });
      
      // Información de la venta
      doc.setFontSize(14);
      doc.setFont('helvetica', 'normal');
      doc.text(`Venta #${this.ventaid}`, 105, 35, { align: 'center' });
      
      // Información del cliente y fecha
      doc.setFontSize(10);
      doc.text(`Cliente: ${this.orden.usuario_nombres} ${this.orden.usuario_apellidos}`, 20, 50);
      doc.text(`Fecha: ${new Date(this.orden.fecha).toLocaleDateString('es-ES')}`, 20, 58);
      doc.text(`Estado: ${this.orden.estado}`, 20, 66);
      doc.text(`Transacción: ${this.orden.transaccion}`, 140, 50);
      doc.text(`Envío: ${this.orden.enviotitulo}`, 140, 58);
      doc.text(`N° Venta: ${this.orden.nventa}`, 140, 66);

      // Información de promoción (si aplica)
      let yPosition = 75;
      if (this.orden.descuento_promocion > 0) {
        doc.setFontSize(9);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 128, 0); // Verde
        doc.text(`PROMOCIÓN APLICADA: ${this.orden.codigo_promocion || 'Descuento especial'}`, 20, yPosition);
        doc.text(`Ahorro: $${this.orden.descuento_promocion.toFixed(2)}`, 20, yPosition + 6);
        doc.setTextColor(0, 0, 0); // Volver a negro
        yPosition += 15;
      }

      // Dirección de envío
      doc.setFontSize(9);
      doc.setFont('helvetica', 'bold');
      doc.text('DIRECCIÓN DE ENVÍO:', 20, yPosition);
      doc.setFont('helvetica', 'normal');
      doc.text(`${this.orden.destinatario}`, 20, yPosition + 8);
      doc.text(`${this.orden.direcciontexto}`, 20, yPosition + 16);
      doc.text(`${this.orden.ciudad}, ${this.orden.provincia} - ${this.orden.codigopostal}`, 20, yPosition + 24);
      
      yPosition += 35;

      // Preparar datos para la tabla de productos
      const headers = [['Producto', 'Categoría', 'Precio Unit.', 'Cantidad', 'Subtotal']];
      
      const data = this.detalles.map(item => [
        item.titulo || 'N/A',
        item.nombrecategoria || 'N/A',
        `$${parseFloat(item.precio).toFixed(2)}`,
        item.cantidad.toString(),
        `$${parseFloat(item.subtotal_detalle).toFixed(2)}`
      ]);

      // Crear tabla de productos
      autoTable(doc, {
        head: headers,
        body: data,
        startY: yPosition,
        styles: {
          fontSize: 9,
          cellPadding: 4
        },
        headStyles: {
          fillColor: [52, 58, 64],
          textColor: 255,
          fontStyle: 'bold'
        },
        alternateRowStyles: {
          fillColor: [248, 249, 250]
        },
        columnStyles: {
          0: { cellWidth: 70 }, // Producto
          1: { cellWidth: 40 }, // Categoría
          2: { cellWidth: 25, halign: 'right' }, // Precio
          3: { cellWidth: 20, halign: 'center' }, // Cantidad
          4: { cellWidth: 30, halign: 'right' } // Subtotal
        }
      });

      // Obtener la posición Y después de la tabla
      const finalY = (doc as any).lastAutoTable.finalY || yPosition + 60;

      // Resumen de totales
      const totalesY = finalY + 10;
      doc.setFontSize(10);
      
      // Subtotal productos
      doc.text('Subtotal productos:', 130, totalesY);
      doc.text(`$${this.orden.subtotal_productos.toFixed(2)}`, 180, totalesY, { align: 'right' });
      
      // Descuento promoción (si aplica)
      let currentY = totalesY + 8;
      if (this.orden.descuento_promocion > 0) {
        doc.setTextColor(0, 128, 0);
        doc.text(`Descuento (${this.orden.codigo_promocion}):`, 130, currentY);
        doc.text(`-$${this.orden.descuento_promocion.toFixed(2)}`, 180, currentY, { align: 'right' });
        doc.setTextColor(0, 0, 0);
        currentY += 8;
      }
      
      // Precio envío
      doc.text('Precio Envío:', 130, currentY);
      doc.text(`$${this.orden.envioprecio.toFixed(2)}`, 180, currentY, { align: 'right' });
      
      // Total final
      currentY += 12;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text('TOTAL PAGADO:', 130, currentY);
      doc.text(`$${this.orden.total_final.toFixed(2)}`, 180, currentY, { align: 'right' });

      // Pie de página
      const pageHeight = doc.internal.pageSize.height;
      doc.setFontSize(8);
      doc.setFont('helvetica', 'italic');
      doc.text('MindFest - Factura de Venta', 105, pageHeight - 20, { align: 'center' });
      doc.text(`Generado el: ${new Date().toLocaleDateString('es-ES')} a las ${new Date().toLocaleTimeString('es-ES')}`, 105, pageHeight - 15, { align: 'center' });

      // Descargar el PDF
      const nombreArchivo = `factura_venta_${this.ventaid}_${new Date().toISOString().split('T')[0]}.pdf`;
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

  exportarExcel(): void {
    if (this.detalles.length === 0) {
      iziToast.warning({
        title: 'Advertencia',
        message: 'No hay datos de la venta para exportar',
        position: 'topRight'
      });
      return;
    }

    this.exportandoExcel = true;

    try {
      // Crear libro de trabajo
      const libro = XLSX.utils.book_new();

      // === HOJA 1: INFORMACIÓN DE LA VENTA ===
      const datosVenta = [
        { 'INFORMACIÓN DE LA VENTA': '' },
        { 'Campo': 'Valor' },
        { 'Campo': 'N° Venta', 'Valor': this.ventaid },
        { 'Campo': 'Cliente', 'Valor': `${this.orden.usuario_nombres} ${this.orden.usuario_apellidos}` },
        { 'Campo': 'Fecha', 'Valor': new Date(this.orden.fecha).toLocaleDateString('es-ES') },
        { 'Campo': 'Estado', 'Valor': this.orden.estado },
        { 'Campo': 'Transacción', 'Valor': this.orden.transaccion },
        { 'Campo': 'N° de Venta', 'Valor': this.orden.nventa },
        { 'Campo': 'Método de Envío', 'Valor': this.orden.enviotitulo },
        { 'Campo': 'Precio Envío', 'Valor': `$${this.orden.envioprecio.toFixed(2)}` },
        { 'Campo': '', 'Valor': '' },
        { 'Campo': 'DIRECCIÓN DE ENVÍO', 'Valor': '' },
        { 'Campo': 'Destinatario', 'Valor': this.orden.destinatario },
        { 'Campo': 'Dirección', 'Valor': this.orden.direcciontexto },
        { 'Campo': 'Ciudad', 'Valor': this.orden.ciudad },
        { 'Campo': 'Provincia', 'Valor': this.orden.provincia },
        { 'Campo': 'Código Postal', 'Valor': this.orden.codigopostal },
        { 'Campo': 'País', 'Valor': this.orden.pais }
      ];

      // Agregar información de promoción si aplica
      if (this.orden.descuento_promocion > 0) {
        datosVenta.push(
          { 'Campo': '', 'Valor': '' },
          { 'Campo': '🎉 PROMOCIÓN APLICADA', 'Valor': '' },
          { 'Campo': 'Código Promoción', 'Valor': this.orden.codigo_promocion || 'N/A' },
          { 'Campo': 'Nombre Promoción', 'Valor': this.orden.nombre_promocion || 'Descuento especial' },
          { 'Campo': 'Descuento', 'Valor': `$${this.orden.descuento_promocion.toFixed(2)}` }
        );
      }

      const hojaVenta = XLSX.utils.json_to_sheet(datosVenta, { skipHeader: true });

      // === HOJA 2: PRODUCTOS DETALLADOS ===
      const datosProductos = this.detalles.map((item, index) => ({
        'N°': index + 1,
        'Producto': item.titulo || 'N/A',
        'Categoría': item.nombrecategoria || 'N/A',
        'Precio Unitario': parseFloat(item.precio).toFixed(2),
        'Cantidad': item.cantidad,
        'Subtotal': parseFloat(item.subtotal_detalle).toFixed(2),
        'ID Producto': item.productoid || 'N/A'
      }));

      const hojaProductos = XLSX.utils.json_to_sheet(datosProductos);

      // === HOJA 3: RESUMEN FINANCIERO ===
      const resumenFinanciero = [
        { 'RESUMEN FINANCIERO': '' },
        { 'Concepto': 'Monto' },
        { 'Concepto': 'Subtotal Productos', 'Monto': `$${this.orden.subtotal_productos.toFixed(2)}` }
      ];

      if (this.orden.descuento_promocion > 0) {
        resumenFinanciero.push({
          'Concepto': `Descuento Promoción (${this.orden.codigo_promocion})`,
          'Monto': `-$${this.orden.descuento_promocion.toFixed(2)}`
        });
      }

      resumenFinanciero.push(
        { 'Concepto': 'Precio Envío', 'Monto': `$${this.orden.envioprecio.toFixed(2)}` },
        { 'Concepto': '', 'Monto': '' },
        { 'Concepto': 'TOTAL PAGADO', 'Monto': `$${this.orden.total_final.toFixed(2)}` }
      );

      if (this.orden.descuento_promocion > 0) {
        resumenFinanciero.push(
          { 'Concepto': '', 'Monto': '' },
          { 'Concepto': '🎉 AHORRO TOTAL CON PROMOCIONES', 'Monto': `$${this.orden.descuento_promocion.toFixed(2)}` }
        );
      }

      const hojaResumen = XLSX.utils.json_to_sheet(resumenFinanciero, { skipHeader: true });

      // === HOJA 4: ANÁLISIS DE LA COMPRA ===
      const totalProductos = this.detalles.length;
      const cantidadTotal = this.detalles.reduce((sum, item) => sum + parseInt(item.cantidad), 0);
      const productoMasCaro = this.detalles.reduce((max, item) => 
        parseFloat(item.precio) > parseFloat(max.precio) ? item : max
      );
      const promedioPrecion = this.orden.subtotal_productos / cantidadTotal;

      const analisisCompra = [
        { 'ANÁLISIS DE LA COMPRA': '' },
        { 'Métrica': 'Valor' },
        { 'Métrica': 'Total de productos diferentes', 'Valor': totalProductos },
        { 'Métrica': 'Cantidad total de artículos', 'Valor': cantidadTotal },
        { 'Métrica': 'Producto más caro', 'Valor': productoMasCaro.titulo },
        { 'Métrica': 'Precio más alto', 'Valor': `$${parseFloat(productoMasCaro.precio).toFixed(2)}` },
        { 'Métrica': 'Precio promedio por artículo', 'Valor': `$${promedioPrecion.toFixed(2)}` },
        { 'Métrica': 'Tiene promoción aplicada', 'Valor': this.orden.descuento_promocion > 0 ? 'SÍ' : 'NO' },
        { 'Métrica': 'Porcentaje de descuento', 'Valor': this.orden.descuento_promocion > 0 ? 
          `${((this.orden.descuento_promocion / (this.orden.subtotal_productos + this.orden.descuento_promocion)) * 100).toFixed(1)}%` : '0%' },
        { 'Métrica': 'Fecha de exportación', 'Valor': new Date().toLocaleDateString('es-ES') }
      ];

      const hojaAnalisis = XLSX.utils.json_to_sheet(analisisCompra, { skipHeader: true });

      // Configurar anchos de columna para todas las hojas
      hojaVenta['!cols'] = [{ wch: 25 }, { wch: 40 }];
      hojaProductos['!cols'] = [
        { wch: 5 }, { wch: 40 }, { wch: 20 }, { wch: 15 }, 
        { wch: 12 }, { wch: 15 }, { wch: 15 }
      ];
      hojaResumen['!cols'] = [{ wch: 35 }, { wch: 20 }];
      hojaAnalisis['!cols'] = [{ wch: 30 }, { wch: 25 }];

      // Agregar hojas al libro
      XLSX.utils.book_append_sheet(libro, hojaVenta, 'Información Venta');
      XLSX.utils.book_append_sheet(libro, hojaProductos, 'Productos Detallados');
      XLSX.utils.book_append_sheet(libro, hojaResumen, 'Resumen Financiero');
      XLSX.utils.book_append_sheet(libro, hojaAnalisis, 'Análisis Compra');

      // Generar y descargar archivo
      const nombreArchivo = `detalle_venta_${this.ventaid}_${new Date().toISOString().split('T')[0]}.xlsx`;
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
}