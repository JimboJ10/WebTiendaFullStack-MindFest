import { escapeHtml } from '../../../../../../shared/frontend-security';
import { sessionMarker } from '../../../auth.interceptor';
import { Component, OnInit } from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import { PromocionService } from '../../../services/promocion.service';
import Swal from 'sweetalert2';

declare var iziToast: any;

// Interfaces para tipado
interface Categoria {
  categoriaid: number;
  nombrecategoria: string;
}

interface Producto {
  productoid: number;
  titulo: string;
  precio: number;
  stock: number;
  portada?: string;
}

interface Usuario {
  usuarioid: number;
  nombres: string;
  apellidos: string;
  email: string;
}

interface RestriccionActiva {
  categorias: boolean;
  productos: boolean;
  usuarios: boolean;
}

@Component({
  standalone: false,
  selector: 'app-edit-promocion',
  templateUrl: './edit-promocion.component.html',
  styleUrls: ['./edit-promocion.component.css']
})
export class EditPromocionComponent implements OnInit {

  public token = sessionMarker() || '';
  public id = '';
  
  // Datos del formulario
  public promocion = {
    codigo: '',
    nombre: '',
    descripcion: '',
    tipo_descuento: 'porcentaje',
    valor_descuento: 0,
    descuento_maximo: null as number | null,
    monto_minimo_compra: 0,
    fecha_inicio: '',
    fecha_fin: '',
    limite_usos: null as number | null,
    limite_por_usuario: 1,
    activo: true,
    visible_publico: false,
    codigo_automatico: false,
    // Restricciones
    categorias_seleccionadas: [] as Categoria[],
    productos_seleccionados: [] as Producto[],
    usuarios_seleccionados: [] as Usuario[]
  };

  // Datos originales para comparar cambios
  public promocion_original: any = {};

  // Datos para selectores
  public categorias: Categoria[] = [];
  public productos: Producto[] = [];
  public clientes: Usuario[] = [];
  
  // Estados
  public load_btn = false;
  public load_data = true;
  public promocion_found = false;
  
  // Configuración de restricciones
  public restriccion_activa: RestriccionActiva = {
    categorias: false,
    productos: false,
    usuarios: false
  };

  // Control de fechas
  public fecha_minima = '';
  public fecha_maxima = '';

  // Estadísticas de uso
  public estadisticas_uso = {
    total_usos: 0,
    ultimo_uso: null,
    usuarios_unicos: 0,
    monto_total_descuento: 0
  };

  constructor(
    private _router: Router,
    private _route: ActivatedRoute,
    private _promocionService: PromocionService
  ) { 
    this.configurar_fechas();
  }

  ngOnInit(): void {
    this._route.params.subscribe(params => {
      this.id = params['id'];
      this.cargar_promocion();
      this.cargar_datos_iniciales();
    });
  }

  configurar_fechas(): void {
    const hoy = new Date();
    this.fecha_minima = hoy.toISOString().split('T')[0];
    
    const fechaMaxima = new Date();
    fechaMaxima.setFullYear(fechaMaxima.getFullYear() + 2);
    this.fecha_maxima = fechaMaxima.toISOString().split('T')[0];
  }

  cargar_promocion(): void {
    this.load_data = true;
    this._promocionService.obtener_promocion(this.id).subscribe(
      response => {
        if (response.promocion) {
          // Cargar datos principales
          this.promocion = {
            codigo: response.promocion.codigo,
            nombre: response.promocion.nombre,
            descripcion: response.promocion.descripcion || '',
            tipo_descuento: response.promocion.tipo_descuento,
            valor_descuento: response.promocion.valor_descuento,
            descuento_maximo: response.promocion.descuento_maximo,
            monto_minimo_compra: response.promocion.monto_minimo_compra || 0,
            fecha_inicio: this.formatear_fecha_input(response.promocion.fecha_inicio),
            fecha_fin: this.formatear_fecha_input(response.promocion.fecha_fin),
            limite_usos: response.promocion.limite_usos,
            limite_por_usuario: response.promocion.limite_por_usuario || 1,
            activo: response.promocion.activo,
            visible_publico: response.promocion.visible_publico || false,
            codigo_automatico: response.promocion.codigo_automatico || false,
            categorias_seleccionadas: response.categorias || [],
            productos_seleccionados: response.productos || [],
            usuarios_seleccionados: response.usuarios || []
          };

          // Guardar copia original
          this.promocion_original = JSON.parse(JSON.stringify(this.promocion));

          // Configurar restricciones activas
          this.restriccion_activa = {
            categorias: (response.categorias && response.categorias.length > 0),
            productos: (response.productos && response.productos.length > 0),
            usuarios: (response.usuarios && response.usuarios.length > 0)
          };

          // Cargar estadísticas
          this.estadisticas_uso = {
            total_usos: response.promocion.usos_actuales || 0,
            ultimo_uso: response.promocion.ultimo_uso || null,
            usuarios_unicos: response.promocion.usuarios_unicos || 0,
            monto_total_descuento: response.promocion.monto_total_descuento || 0
          };

          this.promocion_found = true;
        } else {
          this.promocion_found = false;
          iziToast.error({
            title: 'Error',
            message: 'Promoción no encontrada',
            position: 'topRight'
          });
        }
        this.load_data = false;
      },
      error => {
        console.error('Error al cargar promoción:');
        this.load_data = false;
        this.promocion_found = false;
        iziToast.error({
          title: 'Error',
          message: 'Error al cargar la promoción',
          position: 'topRight'
        });
      }
    );
  }

  cargar_datos_iniciales(): void {
    // Cargar categorías
    this._promocionService.obtener_categorias().subscribe(
      response => {
        this.categorias = response || [];
      },
      error => {
        console.error('Error al cargar categorías:');
      }
    );

    // Cargar productos
    this._promocionService.obtener_productos().subscribe(
      response => {
        this.productos = response || [];
      },
      error => {
        console.error('Error al cargar productos:');
      }
    );

    // Cargar clientes
    this._promocionService.obtener_clientes().subscribe(
      response => {
        this.clientes = response || [];
      },
      error => {
        console.error('Error al cargar clientes:');
      }
    );
  }

  // ======================== VALIDACIONES ========================

  validar_codigo(): void {
    if (this.promocion.codigo.length >= 3 && this.promocion.codigo !== this.promocion_original.codigo) {
      this._promocionService.verificar_codigo(this.promocion.codigo).subscribe(
        response => {
          if (!response.disponible) {
            iziToast.error({
              title: 'Código no disponible',
              message: 'Este código ya está en uso',
              position: 'topRight'
            });
          }
        },
        error => {
          console.error('Error al verificar código:');
        }
      );
    }
  }

  generar_codigo_automatico(): void {
    const nombre = this.promocion.nombre.toUpperCase().replace(/\s+/g, '').substring(0, 8);
    const numero = Math.floor(Math.random() * 1000);
    this.promocion.codigo = `${nombre}${numero}`;
    this.validar_codigo();
  }

  validar_fechas(): void {
    if (this.promocion.fecha_inicio && this.promocion.fecha_fin) {
      const fechaInicio = new Date(this.promocion.fecha_inicio);
      const fechaFin = new Date(this.promocion.fecha_fin);
      
      if (fechaInicio >= fechaFin) {
        iziToast.warning({
          title: 'Fechas inválidas',
          message: 'La fecha de fin debe ser posterior a la fecha de inicio',
          position: 'topRight'
        });
      }
    }
  }

  // ======================== MANEJO DE RESTRICCIONES ========================

  toggle_restriccion(tipo: keyof RestriccionActiva): void {
    this.restriccion_activa[tipo] = !this.restriccion_activa[tipo];
    
    if (!this.restriccion_activa[tipo]) {
      // Limpiar selecciones cuando se desactiva
      switch (tipo) {
        case 'categorias':
          this.promocion.categorias_seleccionadas = [];
          break;
        case 'productos':
          this.promocion.productos_seleccionados = [];
          break;
        case 'usuarios':
          this.promocion.usuarios_seleccionados = [];
          break;
      }
    }
  }

  agregar_categoria(categoria: Categoria): void {
    if (!categoria) return;
    
    const index = this.promocion.categorias_seleccionadas.findIndex(
      c => c.categoriaid === categoria.categoriaid
    );
    
    if (index === -1) {
      this.promocion.categorias_seleccionadas.push(categoria);
    }
  }

  quitar_categoria(index: number): void {
    this.promocion.categorias_seleccionadas.splice(index, 1);
  }

  agregar_producto(producto: Producto): void {
    if (!producto) return;
    
    const index = this.promocion.productos_seleccionados.findIndex(
      p => p.productoid === producto.productoid
    );
    
    if (index === -1) {
      this.promocion.productos_seleccionados.push(producto);
    }
  }

  quitar_producto(index: number): void {
    this.promocion.productos_seleccionados.splice(index, 1);
  }

  agregar_usuario(usuario: Usuario): void {
    if (!usuario) return;
    
    const index = this.promocion.usuarios_seleccionados.findIndex(
      u => u.usuarioid === usuario.usuarioid
    );
    
    if (index === -1) {
      this.promocion.usuarios_seleccionados.push(usuario);
    }
  }

  quitar_usuario(index: number): void {
    this.promocion.usuarios_seleccionados.splice(index, 1);
  }

  // ======================== VALIDACIONES DEL FORMULARIO ========================

  validar_formulario(): boolean {
    // Validaciones básicas
    if (!this.promocion.codigo || this.promocion.codigo.length < 3) {
      iziToast.error({
        title: 'Error',
        message: 'El código debe tener al menos 3 caracteres',
        position: 'topRight'
      });
      return false;
    }

    if (!this.promocion.nombre || this.promocion.nombre.length < 3) {
      iziToast.error({
        title: 'Error',
        message: 'El nombre debe tener al menos 3 caracteres',
        position: 'topRight'
      });
      return false;
    }

    if (!this.promocion.valor_descuento || this.promocion.valor_descuento <= 0) {
      iziToast.error({
        title: 'Error',
        message: 'El valor del descuento debe ser mayor a 0',
        position: 'topRight'
      });
      return false;
    }

    // Validación específica por tipo de descuento
    if (this.promocion.tipo_descuento === 'porcentaje' && this.promocion.valor_descuento > 100) {
      iziToast.error({
        title: 'Error',
        message: 'El porcentaje de descuento no puede ser mayor al 100%',
        position: 'topRight'
      });
      return false;
    }

    // Validación de fechas
    if (!this.promocion.fecha_inicio || !this.promocion.fecha_fin) {
      iziToast.error({
        title: 'Error',
        message: 'Las fechas de inicio y fin son obligatorias',
        position: 'topRight'
      });
      return false;
    }

    const fechaInicio = new Date(this.promocion.fecha_inicio);
    const fechaFin = new Date(this.promocion.fecha_fin);
    
    if (fechaInicio >= fechaFin) {
      iziToast.error({
        title: 'Error',
        message: 'La fecha de fin debe ser posterior a la fecha de inicio',
        position: 'topRight'
      });
      return false;
    }

    // Validación de límites
    if (this.promocion.limite_usos !== null && this.promocion.limite_usos < 1) {
      iziToast.error({
        title: 'Error',
        message: 'El límite de usos debe ser mayor a 0 o estar vacío para ilimitado',
        position: 'topRight'
      });
      return false;
    }

    if (this.promocion.limite_por_usuario < 1) {
      iziToast.error({
        title: 'Error',
        message: 'El límite por usuario debe ser mayor a 0',
        position: 'topRight'
      });
      return false;
    }

    return true;
  }

  // ======================== ACTUALIZAR PROMOCIÓN ========================

  actualizar_promocion(): void {
    if (!this.validar_formulario()) {
      return;
    }

    // Confirmar actualización si hay usos registrados
    if (this.estadisticas_uso.total_usos > 0) {
      Swal.fire({
        title: '⚠️ Promoción en uso',
        html: `
          <div class="text-left">
            <p><strong>Esta promoción ya ha sido utilizada ${escapeHtml(this.estadisticas_uso.total_usos)} veces.</strong></p>
            <p>Los cambios podrían afectar futuras aplicaciones de la promoción.</p>
            <p>¿Estás seguro de continuar?</p>
          </div>
        `,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#28a745',
        cancelButtonColor: '#6c757d',
        confirmButtonText: 'Sí, actualizar',
        cancelButtonText: 'Cancelar'
      }).then((result) => {
        if (result.isConfirmed) {
          this.procesar_actualizacion();
        }
      });
    } else {
      this.procesar_actualizacion();
    }
  }

  procesar_actualizacion(): void {
    this.load_btn = true;

    // Preparar datos para enviar
    const datos_promocion = {
      ...this.promocion,
      // Convertir arrays de IDs para el backend
      categorias: this.restriccion_activa.categorias ? 
        this.promocion.categorias_seleccionadas.map(c => c.categoriaid) : [],
      productos: this.restriccion_activa.productos ? 
        this.promocion.productos_seleccionados.map(p => p.productoid) : [],
      usuarios: this.restriccion_activa.usuarios ? 
        this.promocion.usuarios_seleccionados.map(u => u.usuarioid) : [],
      // Limpiar campos no necesarios
      categorias_seleccionadas: undefined,
      productos_seleccionados: undefined,
      usuarios_seleccionados: undefined
    };

    this._promocionService.actualizar_promocion(this.id, datos_promocion).subscribe(
      response => {
        this.load_btn = false;
        
        Swal.fire({
          icon: 'success',
          title: '¡Promoción actualizada!',
          text: response.message,
          confirmButtonColor: '#28a745',
          timer: 3000,
          timerProgressBar: true
        }).then(() => {
          this._router.navigate(['/panel/promociones']);
        });
      },
      error => {
        this.load_btn = false;
        console.error('Error al actualizar promoción:');
        
        Swal.fire({
          icon: 'error',
          title: 'Error',
          text: error.error?.error || 'Error al actualizar la promoción',
          confirmButtonColor: '#dc3545'
        });
      }
    );
  }

  // ======================== MÉTODOS AUXILIARES ========================

  formatear_fecha_input(fecha: string): string {
    if (!fecha) return '';
    return new Date(fecha).toISOString().split('T')[0];
  }

  obtener_texto_tipo_descuento(): string {
    switch (this.promocion.tipo_descuento) {
      case 'porcentaje': return '%';
      case 'monto_fijo': return '$';
      case 'envio_gratis': return 'Envío gratis';
      default: return '';
    }
  }

  calcular_fecha_minima_fin(): string {
    if (this.promocion.fecha_inicio) {
      const fechaInicio = new Date(this.promocion.fecha_inicio);
      fechaInicio.setDate(fechaInicio.getDate() + 1);
      return fechaInicio.toISOString().split('T')[0];
    }
    return this.fecha_minima;
  }

  hay_cambios(): boolean {
    return JSON.stringify(this.promocion) !== JSON.stringify(this.promocion_original);
  }

  obtener_estado_promocion(): string {
    if (!this.promocion.activo) return 'Inactiva';
    
    const hoy = new Date();
    const fechaInicio = new Date(this.promocion.fecha_inicio);
    const fechaFin = new Date(this.promocion.fecha_fin);
    
    if (hoy < fechaInicio) return 'Programada';
    if (hoy > fechaFin) return 'Expirada';
    if (this.promocion.limite_usos && this.estadisticas_uso.total_usos >= this.promocion.limite_usos) return 'Agotada';
    
    return 'Activa';
  }

  obtener_color_estado(): string {
    const estado = this.obtener_estado_promocion();
    switch (estado) {
      case 'Activa': return 'success';
      case 'Programada': return 'info';
      case 'Expirada': return 'secondary';
      case 'Agotada': return 'warning';
      case 'Inactiva': return 'danger';
      default: return 'secondary';
    }
  }

  cancelar(): void {
    if (this.hay_cambios()) {
      Swal.fire({
        title: '¿Cancelar edición?',
        text: 'Se perderán todos los cambios realizados',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#6c757d',
        cancelButtonColor: '#007bff',
        confirmButtonText: 'Sí, cancelar',
        cancelButtonText: 'Continuar editando'
      }).then((result) => {
        if (result.isConfirmed) {
          this._router.navigate(['/panel/promociones']);
        }
      });
    } else {
      this._router.navigate(['/panel/promociones']);
    }
  }

  ver_historial(): void {
    this._router.navigate(['/panel/promociones', this.id]);
  }

  // ======================== MÉTODOS AUXILIARES PARA EL TEMPLATE ========================

  onCategoriaChange(event: any): void {
    const categoriaId = event.target.value;
    if (categoriaId) {
      const categoria = this.categorias.find(c => c.categoriaid == categoriaId);
      if (categoria) {
        this.agregar_categoria(categoria);
        event.target.value = ''; // Limpiar select
      }
    }
  }

  onProductoChange(event: any): void {
    const productoId = event.target.value;
    if (productoId) {
      const producto = this.productos.find(p => p.productoid == productoId);
      if (producto) {
        this.agregar_producto(producto);
        event.target.value = ''; // Limpiar select
      }
    }
  }

  onUsuarioChange(event: any): void {
    const usuarioId = event.target.value;
    if (usuarioId) {
      const usuario = this.clientes.find(u => u.usuarioid == usuarioId);
      if (usuario) {
        this.agregar_usuario(usuario);
        event.target.value = ''; // Limpiar select
      }
    }
  }
}