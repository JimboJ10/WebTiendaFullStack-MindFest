import { sessionMarker } from '../../../auth.interceptor';
import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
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
  selector: 'app-create-promocion',
  templateUrl: './create-promocion.component.html',
  styleUrls: ['./create-promocion.component.css']
})
export class CreatePromocionComponent implements OnInit {

  public token = sessionMarker() || '';
  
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

  // Datos para selectores
  public categorias: Categoria[] = [];
  public productos: Producto[] = [];
  public clientes: Usuario[] = [];
  
  // Estados
  public load_btn = false;
  public load_data = true;
  
  // Configuración de restricciones - CORREGIDO
  public restriccion_activa: RestriccionActiva = {
    categorias: false,
    productos: false,
    usuarios: false
  };

  // Control de fechas
  public fecha_minima = '';
  public fecha_maxima = '';

  constructor(
    private _router: Router,
    private _promocionService: PromocionService
  ) { 
    this.configurar_fechas();
  }

  ngOnInit(): void {
    this.cargar_datos_iniciales();
  }

  configurar_fechas(): void {
    const hoy = new Date();
    this.fecha_minima = hoy.toISOString().split('T')[0];
    
    const fechaMaxima = new Date();
    fechaMaxima.setFullYear(fechaMaxima.getFullYear() + 2);
    this.fecha_maxima = fechaMaxima.toISOString().split('T')[0];

    // Establecer fecha de inicio por defecto (hoy)
    this.promocion.fecha_inicio = this.fecha_minima;
    
    // Establecer fecha de fin por defecto (30 días después)
    const fechaFin = new Date();
    fechaFin.setDate(fechaFin.getDate() + 30);
    this.promocion.fecha_fin = fechaFin.toISOString().split('T')[0];
  }

  cargar_datos_iniciales(): void {
    this.load_data = true;
    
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
        this.load_data = false;
      },
      error => {
        console.error('Error al cargar clientes:');
        this.load_data = false;
      }
    );
  }

  // ======================== VALIDACIONES ========================

  validar_codigo(): void {
    if (this.promocion.codigo.length >= 3) {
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

  // ======================== CREAR PROMOCIÓN ========================

  crear_promocion(): void {
    if (!this.validar_formulario()) {
      return;
    }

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

    this._promocionService.crear_promocion(datos_promocion).subscribe(
      response => {
        this.load_btn = false;
        
        Swal.fire({
          icon: 'success',
          title: '¡Promoción creada!',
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
        console.error('Error al crear promoción:');
        
        Swal.fire({
          icon: 'error',
          title: 'Error',
          text: error.error?.error || 'Error al crear la promoción',
          confirmButtonColor: '#dc3545'
        });
      }
    );
  }

  // ======================== MÉTODOS AUXILIARES ========================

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

  cancelar(): void {
    Swal.fire({
      title: '¿Cancelar creación?',
      text: 'Se perderán todos los datos ingresados',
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
  }

  // ======================== MÉTODOS AUXILIARES PARA EL TEMPLATE ========================

  // Para las funciones de los selects en el template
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