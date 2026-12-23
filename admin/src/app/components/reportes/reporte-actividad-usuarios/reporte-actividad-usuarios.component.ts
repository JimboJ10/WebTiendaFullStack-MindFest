import { sessionMarker } from '../../../auth.interceptor';
import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ReportesService } from '../../../services/reportes.service';
import { EmpleadosService } from '../../../services/empleados.service';
import { ReporteActividadUsuarios, ActividadUsuario, ResumenActividadUsuarios } from '../../../models/reportes.model';
import Swal from 'sweetalert2';

@Component({
  standalone: false,
  selector: 'app-reporte-actividad-usuarios',
  templateUrl: './reporte-actividad-usuarios.component.html',
  styleUrls: ['./reporte-actividad-usuarios.component.css']
})
export class ReporteActividadUsuariosComponent implements OnInit {

  public token = sessionMarker() || '';
  
  // Datos del reporte
  public usuarios: ActividadUsuario[] = [];
  public resumen: ResumenActividadUsuarios = {} as ResumenActividadUsuarios;
  public usuarios_filtrados: ActividadUsuario[] = [];
  
  // Filtros
  public filtros = {
    fecha_inicio: '',
    fecha_fin: '',
    tipo_usuario: 'todos',
    departamento: '',
    limite: '100'
  };
  
  // Datos auxiliares
  public departamentos: any[] = [];
  public tipos_usuario = [
    { valor: 'todos', nombre: 'Todos los tipos' },
    { valor: 'Administrador', nombre: 'Administradores' },
    { valor: 'Empleado', nombre: 'Empleados' },
    { valor: 'Cliente', nombre: 'Clientes' }
  ];
  
  // Estados y configuración
  public load_data = false;
  public load_departamentos = true;
  public mostrar_filtros = true;
  public filtro_busqueda = '';
  public orden_campo = 'ultima_actividad';
  public orden_direccion = 'desc';
  
  // Paginación
  public pagina_actual = 1;
  public registros_por_pagina = 20;

  constructor(
    private _reportesService: ReportesService,
    private _empleadosService: EmpleadosService,
    private _router: Router
  ) {
    // Establecer fechas por defecto (últimos 30 días)
    const hoy = new Date();
    const hace30Dias = new Date();
    hace30Dias.setDate(hoy.getDate() - 30);
    
    this.filtros.fecha_fin = hoy.toISOString().split('T')[0];
    this.filtros.fecha_inicio = hace30Dias.toISOString().split('T')[0];
  }

  ngOnInit(): void {
    this.cargar_datos_iniciales();
    this.generar_reporte();
  }

  regresar() {
    this._router.navigate(['/panel/reportes']);
  }

  cargar_datos_iniciales() {
    this.load_departamentos = true;
    
    this._empleadosService.listar_departamentos(this.token).subscribe(
      response => {
        this.departamentos = response || [];
        this.load_departamentos = false;
      },
      error => {
        console.error('Error al cargar departamentos:');
        this.load_departamentos = false;
      }
    );
  }

  generar_reporte() {
    if (!this.validar_filtros()) return;
    
    this.load_data = true;
    
    this._reportesService.reporte_actividad_usuarios(
      this.filtros.fecha_inicio,
      this.filtros.fecha_fin,
      this.filtros.tipo_usuario,
      this.filtros.departamento,
      this.filtros.limite,
      this.token
    ).subscribe(
      response => {
        this.usuarios = response.usuarios || [];
        this.resumen = response.resumen || {} as ResumenActividadUsuarios;
        this.aplicar_filtros();
        this.load_data = false;
        
        if (this.usuarios.length === 0) {
          Swal.fire({
            icon: 'info',
            title: 'Sin resultados',
            text: 'No se encontró actividad de usuarios en el período seleccionado',
            confirmButtonColor: '#17a2b8'
          });
        }
      },
      error => {
        console.error('Error al generar reporte:');
        this.load_data = false;
        
        Swal.fire({
          icon: 'error',
          title: 'Error al generar reporte',
          text: error.error?.error || 'Error en el servidor',
          confirmButtonColor: '#dc3545'
        });
      }
    );
  }

  validar_filtros(): boolean {
    if (!this.filtros.fecha_inicio || !this.filtros.fecha_fin) {
      Swal.fire({
        icon: 'warning',
        title: 'Filtros incompletos',
        text: 'Por favor selecciona las fechas de inicio y fin',
        confirmButtonColor: '#ffc107'
      });
      return false;
    }
    
    if (this.filtros.fecha_inicio > this.filtros.fecha_fin) {
      Swal.fire({
        icon: 'warning',
        title: 'Fechas inválidas',
        text: 'La fecha de inicio no puede ser mayor a la fecha de fin',
        confirmButtonColor: '#ffc107'
      });
      return false;
    }
    
    return true;
  }

  aplicar_filtros() {
    let usuarios_temp = [...this.usuarios];
    
    // Filtro de búsqueda por texto
    if (this.filtro_busqueda.trim()) {
      const busqueda = this.filtro_busqueda.toLowerCase();
      usuarios_temp = usuarios_temp.filter(usuario => 
        usuario.usuario.toLowerCase().includes(busqueda) ||
        usuario.email.toLowerCase().includes(busqueda) ||
        (usuario.departamento && usuario.departamento.toLowerCase().includes(busqueda)) ||
        (usuario.cargo && usuario.cargo.toLowerCase().includes(busqueda)) ||
        (usuario.codigo_empleado && usuario.codigo_empleado.toLowerCase().includes(busqueda))
      );
    }
    
    // Ordenamiento
    usuarios_temp.sort((a, b) => {
      let valorA: any, valorB: any;
      
      switch (this.orden_campo) {
        case 'usuario':
          valorA = a.usuario;
          valorB = b.usuario;
          break;
        case 'tipo_usuario':
          valorA = a.tipo_usuario;
          valorB = b.tipo_usuario;
          break;
        case 'departamento':
          valorA = a.departamento || '';
          valorB = b.departamento || '';
          break;
        case 'ultima_actividad':
          valorA = new Date(a.ultima_actividad);
          valorB = new Date(b.ultima_actividad);
          break;
        case 'dias_sin_actividad':
          valorA = a.dias_sin_actividad;
          valorB = b.dias_sin_actividad;
          break;
        case 'total_actividad':
          valorA = a.ventas_como_cliente + a.ventas_procesadas + a.ordenes_compra_creadas + a.movimientos_financieros;
          valorB = b.ventas_como_cliente + b.ventas_procesadas + b.ordenes_compra_creadas + b.movimientos_financieros;
          break;
        default:
          valorA = a.usuario;
          valorB = b.usuario;
      }
      
      if (this.orden_direccion === 'asc') {
        return valorA > valorB ? 1 : -1;
      } else {
        return valorA < valorB ? 1 : -1;
      }
    });
    
    this.usuarios_filtrados = usuarios_temp;
    this.pagina_actual = 1;
  }

  cambiar_orden(campo: string) {
    if (this.orden_campo === campo) {
      this.orden_direccion = this.orden_direccion === 'asc' ? 'desc' : 'asc';
    } else {
      this.orden_campo = campo;
      this.orden_direccion = 'desc';
    }
    this.aplicar_filtros();
  }

  obtener_usuarios_paginados() {
    const inicio = (this.pagina_actual - 1) * this.registros_por_pagina;
    const fin = inicio + this.registros_por_pagina;
    return this.usuarios_filtrados.slice(inicio, fin);
  }

  get total_paginas() {
    return Math.ceil(this.usuarios_filtrados.length / this.registros_por_pagina);
  }

  cambiar_pagina(pagina: number) {
    if (pagina >= 1 && pagina <= this.total_paginas) {
      this.pagina_actual = pagina;
    }
  }

  limpiar_filtros() {
    this.filtros = {
      fecha_inicio: '',
      fecha_fin: '',
      tipo_usuario: 'todos',
      departamento: '',
      limite: '100'
    };
    
    const hoy = new Date();
    const hace30Dias = new Date();
    hace30Dias.setDate(hoy.getDate() - 30);
    
    this.filtros.fecha_fin = hoy.toISOString().split('T')[0];
    this.filtros.fecha_inicio = hace30Dias.toISOString().split('T')[0];
    
    this.filtro_busqueda = '';
    this.generar_reporte();
  }

  // ================= EXPORTACIÓN PDF =================
  async exportar_pdf(): Promise<void> {
    if (this.usuarios_filtrados.length === 0) {
      Swal.fire({
        icon: 'warning',
        title: 'Sin datos',
        text: 'No hay datos para exportar',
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
      doc.text('REPORTE DE ACTIVIDAD DE USUARIOS', pageWidth / 2, 25, { align: 'center' });
      
      yPosition = 45;
  
      // ================= INFORMACIÓN DEL REPORTE =================
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(0, 0, 0);
      
      const filtrosInfo = [
        `Período: ${this.formatear_fecha_simple(this.filtros.fecha_inicio)} - ${this.formatear_fecha_simple(this.filtros.fecha_fin)}`,
        `Tipo de usuario: ${this.obtener_nombre_tipo_usuario(this.filtros.tipo_usuario)}`,
        `Departamento: ${this.obtener_nombre_departamento(this.filtros.departamento)}`,
        `Generado: ${this.obtener_fecha_hora_ecuador()}`
      ];
  
      filtrosInfo.forEach((info, index) => {
        doc.text(info, 20, yPosition + (index * 5));
      });
      
      yPosition += 35;
  
      // ================= RESUMEN ESTADÍSTICAS =================
      if (this.resumen.total_usuarios > 0) {
        doc.setFontSize(14);
        doc.setFont('helvetica', 'bold');
        doc.text('RESUMEN EJECUTIVO', 20, yPosition);
        yPosition += 10;
  
        const resumenData = [
          ['Total de Usuarios', this.resumen.total_usuarios.toString()],
          ['Usuarios Activos', this.resumen.usuarios_activos.toString()],
          ['Empleados', this.resumen.empleados.toString()],
          ['Ventas Procesadas', this.resumen.total_ventas_procesadas.toString()],
          ['Con Actividad Reciente (30 días)', this.resumen.con_actividad_reciente.toString()],
          ['Sin Actividad (30 días)', this.resumen.sin_actividad_30_dias.toString()]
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
      }
  
      // ================= NUEVA PÁGINA PARA DETALLE =================
      doc.addPage();
      yPosition = 20;
  
      doc.setFontSize(16);
      doc.setFont('helvetica', 'bold');
      doc.text('DETALLE DE ACTIVIDAD DE USUARIOS', 20, yPosition);
      
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.text(`Total de registros: ${this.usuarios_filtrados.length}`, 20, yPosition + 10);
      
      yPosition += 25;
  
      // ================= TABLA PRINCIPAL CON DATOS COMPLETOS =================
      const tableHeaders = [
        'Usuario/Email', 'Tipo Usuario', 'Departamento/Cargo', 'Código Empleado', 
        'Ventas Cliente', 'Ventas Proc.', 'Órdenes Compra', 'Mov. Financieros', 
        'Asientos Cont.', 'Act. Empleado', 'Última Actividad', 'Estado Actividad'
      ];
  
      const tableData = this.usuarios_filtrados.map(usuario => [
        // Usuario/Email (sin truncar)
        `${usuario.usuario}\n${usuario.email}`,
        // Tipo Usuario completo
        usuario.tipo_usuario,
        // Departamento/Cargo completo
        `${usuario.departamento || 'Cliente externo'}\n${usuario.cargo || 'Sin cargo'}`,
        // Código Empleado
        usuario.codigo_empleado || 'N/A',
        // Ventas como Cliente
        usuario.ventas_como_cliente.toString(),
        // Ventas Procesadas
        usuario.ventas_procesadas.toString(),
        // Órdenes de Compra
        usuario.ordenes_compra_creadas.toString(),
        // Movimientos Financieros
        usuario.movimientos_financieros.toString(),
        // Asientos Contables
        usuario.asientos_contables.toString(),
        // Actividades como Empleado
        usuario.actividades_como_empleado.toString(),
        // Última Actividad
        this.formatear_fecha_hora_completa(usuario.ultima_actividad),
        // Estado de Actividad
        `${this.obtener_estado_actividad_completo(usuario.dias_sin_actividad)}\n(${usuario.dias_sin_actividad} días)`
      ]);
  
      autoTable(doc, {
        startY: yPosition,
        head: [tableHeaders],
        body: tableData,
        theme: 'striped',
        headStyles: { 
          fillColor: [23, 162, 184],
          textColor: [255, 255, 255],
          fontSize: 8,
          fontStyle: 'bold',
          halign: 'center',
          valign: 'middle'
        },
        bodyStyles: { 
          fontSize: 7, 
          cellPadding: 3,
          valign: 'top',
          lineColor: [200, 200, 200],
          lineWidth: 0.1
        },
        columnStyles: {
          0: { cellWidth: 35, halign: 'left' },   // Usuario/Email - más ancho
          1: { cellWidth: 20, halign: 'center' }, // Tipo Usuario
          2: { cellWidth: 30, halign: 'left' },   // Departamento/Cargo - más ancho
          3: { cellWidth: 18, halign: 'center' }, // Código Empleado
          4: { cellWidth: 12, halign: 'center' }, // Ventas Cliente
          5: { cellWidth: 12, halign: 'center' }, // Ventas Proc
          6: { cellWidth: 12, halign: 'center' }, // Órdenes
          7: { cellWidth: 12, halign: 'center' }, // Mov. Financieros
          8: { cellWidth: 12, halign: 'center' }, // Asientos
          9: { cellWidth: 12, halign: 'center' }, // Act. Empleado
          10: { cellWidth: 25, halign: 'center' }, // Última Actividad
          11: { cellWidth: 20, halign: 'center' }  // Estado
        },
        margin: { left: 10, right: 10 },
        styles: {
          overflow: 'linebreak',
          cellWidth: 'wrap'
        },
        didDrawPage: (data) => {
          // Pie de página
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
  
      // ================= GUARDAR ARCHIVO =================
      const fileName = `Actividad_Usuarios_${new Date().toISOString().split('T')[0]}.pdf`;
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

  // ================= MÉTODOS AUXILIARES PARA PDF =================
  formatear_fecha_hora_completa(fecha: string): string {
    if (!fecha || fecha === '1900-01-01T00:00:00.000Z') return 'Sin actividad registrada';
    
    const fechaObj = new Date(fecha);
    const dia = fechaObj.getDate().toString().padStart(2, '0');
    const mes = (fechaObj.getMonth() + 1).toString().padStart(2, '0');
    const año = fechaObj.getFullYear().toString().substr(-2);
    const hora = fechaObj.getHours().toString().padStart(2, '0');
    const minutos = fechaObj.getMinutes().toString().padStart(2, '0');
    
    return `${dia}/${mes}/${año}\n${hora}:${minutos}`;
  }

  obtener_estado_actividad_completo(dias: number): string {
    if (dias <= 7) return 'Muy Activo';
    if (dias <= 30) return 'Activo';
    if (dias <= 90) return 'Poco Activo';
    return 'Inactivo';
  }

  obtener_fecha_hora_ecuador(): string {
    const ahora = new Date();
    const horaUTC = ahora.getTime() + (ahora.getTimezoneOffset() * 60000);
    const horaEcuador = new Date(horaUTC + (-5 * 3600000));
    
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
    if (!fecha || fecha === '1900-01-01T00:00:00.000Z') return 'Sin actividad';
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

  abreviar_tipo_usuario(tipo: string): string {
    switch (tipo) {
      case 'Administrador': return 'Admin';
      case 'Empleado': return 'Emp';
      case 'Cliente': return 'Cliente';
      default: return tipo;
    }
  }

  obtener_estado_actividad_corto(dias: number): string {
    if (dias <= 7) return 'Muy activo';
    if (dias <= 30) return 'Activo';
    if (dias <= 90) return 'Poco activo';
    return 'Inactivo';
  }

  obtener_nombre_tipo_usuario(valor: string): string {
    const tipo = this.tipos_usuario.find(t => t.valor === valor);
    return tipo ? tipo.nombre : 'Todos';
  }

  obtener_nombre_departamento(departamentoId: string): string {
    if (!departamentoId) return 'Todos los departamentos';
    const dept = this.departamentos.find(d => d.departamentoid.toString() === departamentoId);
    return dept ? dept.nombre : 'Departamento desconocido';
  }

  // ================= EXPORTACIÓN EXCEL (MÉTODO EXISTENTE) =================
  async exportar_excel(): Promise<void> {
    if (this.usuarios_filtrados.length === 0) {
      Swal.fire({
        icon: 'warning',
        title: 'Sin datos',
        text: 'No hay datos para exportar',
        confirmButtonColor: '#ffc107'
      });
      return;
    }

    const datos_exportar = this.usuarios_filtrados.map(usuario => ({
      'Usuario': usuario.usuario,
      'Email': usuario.email,
      'Tipo': usuario.tipo_usuario,
      'Estado': usuario.estado_usuario,
      'Departamento': usuario.departamento || 'N/A',
      'Cargo': usuario.cargo || 'N/A',
      'Código Empleado': usuario.codigo_empleado || 'N/A',
      'Roles': usuario.roles || 'N/A',
      'Ventas como Cliente': usuario.ventas_como_cliente,
      'Ventas Procesadas': usuario.ventas_procesadas,
      'Órdenes de Compra': usuario.ordenes_compra_creadas,
      'Movimientos Financieros': usuario.movimientos_financieros,
      'Asientos Contables': usuario.asientos_contables,
      'Actividades como Empleado': usuario.actividades_como_empleado,
      'Actividades Registradas': usuario.actividades_registradas,
      'Última Actividad': this.formatear_fecha_hora(usuario.ultima_actividad),
      'Días sin Actividad': usuario.dias_sin_actividad,
      'Fecha Registro': this.formatear_fecha(usuario.fecha_registro)
    }));

    const XLSX = await import('xlsx');
    const ws = XLSX.utils.json_to_sheet(datos_exportar);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Actividad de Usuarios');

    const fecha_actual = new Date().toISOString().split('T')[0];
    const nombre_archivo = `reporte_actividad_usuarios_${fecha_actual}.xlsx`;
    
    XLSX.writeFile(wb, nombre_archivo);

    Swal.fire({
      icon: 'success',
      title: 'Reporte exportado',
      text: `Se ha descargado el archivo: ${nombre_archivo}`,
      confirmButtonColor: '#28a745',
      timer: 3000,
      timerProgressBar: true
    });
  }

  // ================= MÉTODOS DE UTILIDAD EXISTENTES =================
  formatear_fecha(fecha: string): string {
    if (!fecha) return 'N/A';
    return new Date(fecha).toLocaleDateString('es-ES');
  }

  formatear_fecha_hora(fecha: string): string {
    if (!fecha || fecha === '1900-01-01T00:00:00.000Z') return 'Sin actividad';
    return new Date(fecha).toLocaleString('es-ES');
  }

  obtener_badge_tipo_usuario(tipo: string): string {
    switch (tipo) {
      case 'Administrador': return 'badge-danger';
      case 'Empleado': return 'badge-warning';
      case 'Cliente': return 'badge-info';
      default: return 'badge-secondary';
    }
  }

  obtener_badge_estado(estado: string): string {
    switch (estado) {
      case 'Activo': return 'badge-success';
      case 'Inactivo': return 'badge-secondary';
      default: return 'badge-dark';
    }
  }

  obtener_icono_orden(campo: string): string {
    if (this.orden_campo !== campo) return 'fa-sort';
    return this.orden_direccion === 'asc' ? 'fa-sort-up' : 'fa-sort-down';
  }

  calcular_total_actividad(usuario: ActividadUsuario): number {
    return usuario.ventas_como_cliente + usuario.ventas_procesadas + 
           usuario.ordenes_compra_creadas + usuario.movimientos_financieros + 
           usuario.asientos_contables + usuario.actividades_como_empleado + 
           usuario.actividades_registradas;
  }

  obtener_nivel_actividad(dias: number): { texto: string, clase: string } {
    if (dias <= 7) return { texto: 'Muy activo', clase: 'text-success' };
    if (dias <= 30) return { texto: 'Activo', clase: 'text-primary' };
    if (dias <= 90) return { texto: 'Poco activo', clase: 'text-warning' };
    return { texto: 'Inactivo', clase: 'text-danger' };
  }
}