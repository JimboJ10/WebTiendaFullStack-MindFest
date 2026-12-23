import { sessionMarker, currentProfile } from '../../auth.interceptor';
import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { ClienteService } from '../../services/cliente.service';
import { GLOBAL } from '../../services/GLOBAL';
import { firstValueFrom, timeout } from 'rxjs';
import { Router } from '@angular/router';

declare var iziToast: any;
declare var Cleave: any;
declare var StickySidebar: any;
declare var paypal: any;

@Component({
  standalone: false,
  selector: 'app-carrito',
  templateUrl: './carrito.component.html',
  styleUrls: ['./carrito.component.css']
})
export class CarritoComponent implements OnInit {

  @ViewChild('paypal', { static: true }) paypalElement!: ElementRef;
  nombres: string | null = null;
  usuarioid: any;
  carrito_arr: Array<any> = [];
  url: string;
  subtotal = 0;
  total_pagar: number = 0;
  direccion_principal: any = {};
  envios: Array<any> = [];
  precio_envio = "0";
  envio_titulo: string = 'Envío gratis';
  direccionValida: boolean = false;
  loading: boolean = false;

  constructor(
    private _clienteService: ClienteService,
    private _router: Router
  ) {
    this.url = GLOBAL.url;

  }

  ngOnInit(): void {
    this.nombres = currentProfile()?.nombres ?? null;
    this.usuarioid = sessionMarker();

    this.obtenerDireccionPrincipal(this.usuarioid);
    this.init_data();

    const sidebar = new StickySidebar('.sidebar-sticky', { topSpacing: 20 });

    const compraRealizada = localStorage.getItem('compraRealizada');
    if (compraRealizada === 'true') {
      iziToast.show({
        title: 'Success',
        titleColor: '#1DC74C',
        color: '#FFF',
        class: 'text-success',
        position: 'topRight',
        message: 'Compra realizada con éxito',
      });
      localStorage.removeItem('compraRealizada');
    }
    
  }

  promocionAplicada: any = null;
  descuentoPromocion: number = 0;

  onPromocionAplicada(evento: any): void {
    this.promocionAplicada = evento;
    this.descuentoPromocion = evento.descuento;
    this.calcular_total();
    

  }

  onPromocionRemovida(): void {
    this.promocionAplicada = null;
    this.descuentoPromocion = 0;
    this.calcular_total();
  }

  ngAfterViewInit(): void {

    if (this.paypalElement) {
      this.configurarPayPal();
    } else {
      console.error('Elemento de PayPal no está presente en el DOM.');
    }
  }

  avisoPago = '';
  pendiente = '';

  async configurarPayPal() {
    try {
      const config = await firstValueFrom(this._clienteService.configuracionPago());
      this.envios = config.envios;
      if (!config.clientId) {
        this.avisoPago = 'El pago con PayPal no está disponible en este momento. Tu carrito seguirá guardado.';
        return;
      }
      if (config.pending) {
        this.pendiente = config.pending;
        this.avisoPago = 'Tienes una compra pendiente de confirmación. Comprueba su estado antes de volver a pagar.';
        return;
      }
      if (typeof paypal === 'undefined') {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script');
          const nonce = document.querySelector<HTMLMetaElement>('meta[name="paypal-csp-nonce"]')?.content;
          if (nonce && nonce !== 'PAYPAL_CSP_NONCE') {
            script.nonce = nonce;
            script.setAttribute('data-csp-nonce', nonce);
          }
          script.src = 'https://www.paypal.com/sdk/js?currency=USD&intent=capture&client-id=' + encodeURIComponent(config.clientId);
          script.onload = () => resolve();
          script.onerror = () => reject();
          document.head.appendChild(script);
        });
      }
      await paypal.Buttons({
        style: { layout: 'horizontal' },
        createOrder: async () => {
          this.avisoPago = '';
          if (!this.direccionValida || !this.carrito_arr.length) {
            this.avisoPago = 'Comprueba tu dirección de envío y los productos del carrito.';
            throw new Error('Compra incompleta');
          }
          try {
            const result = await firstValueFrom(this._clienteService.crearOrden({
              direccionid: this.direccion_principal.direccionid,
              envio_titulo: this.envio_titulo,
              cupon: this.promocionAplicada?.codigo || '',
              total_esperado: Math.round(this.total_pagar * 100)
            }));
            return result.id;
          } catch (err: any) {
            this.avisoPago = err.error?.error || 'No se pudo iniciar el pago. Revisa tu carrito.';
            this.actualizarCarrito();
            throw err;
          }
        },
        onApprove: (data: any) => this.confirmarPago(data.orderID),
        onError: () => {
          this.loading = false;
          this.avisoPago ||= 'No pudimos conectar con PayPal. Inténtalo más tarde.';
        }
      }).render(this.paypalElement.nativeElement);
    } catch {
      this.avisoPago = 'No se pudo cargar PayPal. Tu carrito seguirá guardado.';
    }
  }

  async confirmarPago(orderID: string) {
    if (this.loading || !orderID) return;
    this.loading = true;
    try {
      const venta = await firstValueFrom(this._clienteService.registrarVenta({ orderID }));
      this.pendiente = '';
      if (venta.nueva) {
        try {
          await firstValueFrom(this._clienteService.enviarCorreoCompra(venta.ventaid).pipe(timeout(8000)));
        } catch {
          iziToast.info({ message: 'Compra confirmada. No se pudo confirmar el envío del correo.' });
        }
      }
      iziToast.success({ message: 'Compra confirmada. Consulta los detalles en tus pedidos.' });
      this._router.navigate(['/cuenta/ordenes']);
    } catch (err: any) {
      this.avisoPago = err.error?.error || 'No se pudo confirmar el pago. Revisa tus pedidos antes de volver a pagar.';
      this.pendiente = orderID;
    } finally {
      this.loading = false;
    }
  }

  init_data(){
    this._clienteService.obtenerCarritoCliente(this.usuarioid).subscribe(
      response => {
        this.carrito_arr = response;
        this.calcular_carrito();
      }
    );
  }

  calcular_carrito() {
    this.subtotal = this.carrito_arr.reduce((acc, item) => acc + (parseFloat(item.precio_carrito || '0') * (item.cantidad || 1)), 0);
    this.total_pagar = this.subtotal;
  
    this.subtotal = parseFloat(this.subtotal.toFixed(2)) || 0;
    this.total_pagar = parseFloat(this.total_pagar.toFixed(2)) || 0;
    this.calcular_total();
  }
  

  eliminar_item(id: any): void {
    this._clienteService.eliminarCarritoCliente(id).subscribe(
      response => {
        iziToast.show({
          title: 'Success',
          titleColor: '#1DC74C',
          color: '#FFF',
          class: 'text-success',
          position: 'topRight',
          message: 'Se quito el producto correctamente',
        });
        this._clienteService.obtenerCarritoCliente(this.usuarioid).subscribe(
          response => {
            this.carrito_arr = response;
            this.calcular_carrito();
          }
        );
      }
    );
  }

  actualizarCarrito(): void {
    this._clienteService.obtenerCarritoCliente(this.usuarioid).subscribe(
      response => {
        this.carrito_arr = response;
        this.calcular_carrito();
      },
      error => {

      }
    );
  }
  

  obtenerDireccionPrincipal(usuarioid: string): void {
    this._clienteService.obtenerDireccionPrincipalCliente(usuarioid).subscribe(
      response => {
        this.direccion_principal = response;

        this.verificarDireccion(); // Verificar la dirección después de obtenerla
      },
      error => {

      }
    );
  }

  calcular_total() {
    const envio = parseFloat(this.precio_envio) || 0;
    let totalConDescuento = this.subtotal - this.descuentoPromocion;
    
    // Aplicar descuento de envío gratis si corresponde
    let precioEnvioFinal = envio;
    if (this.promocionAplicada?.promocion?.tipo_descuento === 'envio_gratis') {
      precioEnvioFinal = 0;
    }
    
    this.total_pagar = parseFloat((totalConDescuento + precioEnvioFinal).toFixed(2));
  }
  
  verificarDireccion() {
    this.direccionValida = !!this.direccion_principal && !!this.direccion_principal.direccionid;
  }

  actualizarDireccion(direccion: any) {
    this.direccion_principal = direccion;
    this.verificarDireccion();
  }

  guardarDireccion(nuevaDireccion: any) {
    this.actualizarDireccion(nuevaDireccion);
  }

}
