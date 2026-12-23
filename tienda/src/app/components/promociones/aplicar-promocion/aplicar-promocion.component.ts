import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { PromocionService } from '../../../services/promocion.service';

declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-aplicar-promocion',
  templateUrl: './aplicar-promocion.component.html',
  styleUrls: ['./aplicar-promocion.component.css']
})
export class AplicarPromocionComponent implements OnInit {

  @Input() carrito: any[] = [];
  @Input() totalCarrito: number = 0;
  @Input() usuarioid: string = '';
  @Output() promocionAplicada = new EventEmitter<any>();
  @Output() promocionRemovida = new EventEmitter<void>();

  codigoPromocion: string = '';
  promocionActual: any = null;
  descuentoCalculado: number = 0;
  validandoCodigo: boolean = false;
  promocionesPublicas: any[] = [];
  mostrarPromociones: boolean = false;

  constructor(private promocionService: PromocionService) { }

  ngOnInit(): void {
    this.cargarPromocionesPublicas();
    this.buscarPromocionAutomatica();
  }

  cargarPromocionesPublicas(): void {
    this.promocionService.listarPromocionesPublicas().subscribe({
      next: (response) => {
        this.promocionesPublicas = response;
      },
      error: (error) => {
        console.error('Error al cargar promociones públicas:');
      }
    });
  }

  buscarPromocionAutomatica(): void {
    if (this.carrito.length === 0) return;

    this.promocionService.aplicarPromocionAutomatica(this.carrito, this.usuarioid).subscribe({
      next: (response) => {
        if (response.promocion_aplicada) {
          this.aplicarPromocionInterna(response.promocion_aplicada, response.descuento_calculado);
          iziToast.info({
            title: 'Promoción Automática',
            message: `Se aplicó automáticamente: ${response.promocion_aplicada.nombre}`,
            position: 'topRight'
          });
        }
      },
      error: (error) => {
        console.error('Error al buscar promoción automática:');
      }
    });
  }

  validarCodigo(): void {
    if (!this.codigoPromocion.trim()) {
      iziToast.warning({
        title: 'Atención',
        message: 'Por favor ingresa un código de promoción',
        position: 'topRight'
      });
      return;
    }

    this.validandoCodigo = true;

    this.promocionService.validarCodigoPromocion(this.codigoPromocion, this.carrito, this.usuarioid).subscribe({
      next: (response) => {
        this.validandoCodigo = false;
        if (response.valida) {
          this.aplicarPromocionInterna(response.promocion, response.descuento_calculado);
          iziToast.success({
            title: 'Promoción Aplicada',
            message: `¡Promoción "${response.promocion.nombre}" aplicada con éxito!`,
            position: 'topRight'
          });
        }
      },
      error: (error) => {
        this.validandoCodigo = false;
        const mensaje = error.error?.error || 'Código de promoción inválido';
        iziToast.error({
          title: 'Error',
          message: mensaje,
          position: 'topRight'
        });
      }
    });
  }

  aplicarPromocionPublica(promocion: any): void {
    this.validandoCodigo = true;
    this.codigoPromocion = promocion.codigo;
    
    this.promocionService.validarCodigoPromocion(promocion.codigo, this.carrito, this.usuarioid).subscribe({
      next: (response) => {
        this.validandoCodigo = false;
        if (response.valida) {
          this.aplicarPromocionInterna(response.promocion, response.descuento_calculado);
          this.mostrarPromociones = false;
          iziToast.success({
            title: 'Promoción Aplicada',
            message: `¡Promoción "${response.promocion.nombre}" aplicada!`,
            position: 'topRight'
          });
        }
      },
      error: (error) => {
        this.validandoCodigo = false;
        const mensaje = error.error?.error || 'No se pudo aplicar la promoción';
        iziToast.error({
          title: 'Error',
          message: mensaje,
          position: 'topRight'
        });
      }
    });
  }

  private aplicarPromocionInterna(promocion: any, descuento: number): void {
    this.promocionActual = promocion;
    this.descuentoCalculado = descuento;
    
    this.promocionAplicada.emit({
      promocion: promocion,
      descuento: descuento,
      codigo: promocion.codigo
    });
  }

  removerPromocion(): void {
    this.promocionActual = null;
    this.descuentoCalculado = 0;
    this.codigoPromocion = '';
    this.promocionRemovida.emit();
    
    iziToast.info({
      title: 'Promoción Removida',
      message: 'La promoción ha sido removida del carrito',
      position: 'topRight'
    });
  }

  obtenerTextoDescuento(promocion: any): string {
    switch (promocion.tipo_descuento) {
      case 'porcentaje':
        return `${promocion.valor_descuento}% de descuento`;
      case 'monto_fijo':
        return `$${promocion.valor_descuento} de descuento`;
      case 'envio_gratis':
        return 'Envío gratuito';
      default:
        return 'Descuento especial';
    }
  }

  obtenerFechaVencimiento(fechaFin: string): string {
    const fecha = new Date(fechaFin);
    return fecha.toLocaleDateString('es-ES');
  }
}