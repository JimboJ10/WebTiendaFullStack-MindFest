import { sessionMarker, signOut } from '../../auth.interceptor';
import { Component, HostListener, OnDestroy, OnInit } from '@angular/core';
import { ClienteService } from '../../services/cliente.service';
import { GLOBAL } from '../../services/GLOBAL';
import { io } from 'socket.io-client';
import { NavigationEnd, Router } from '@angular/router';
import { debounceTime, distinctUntilChanged, Subject } from 'rxjs';

declare var iziToast:any;

@Component({
  standalone: false,
  selector: 'app-nav',
  templateUrl: './nav.component.html',
  styleUrls: ['./nav.component.css']
})
export class NavComponent implements OnInit, OnDestroy {

  nombres: string | null = null;
  usuarioid: any;
  categorias: any[] = [];
  op_cart = false;
  carrito_arr: Array<any> = [];
  url: string;
  subtotal = 0;
  socket = io('http://localhost:3000', { withCredentials: true, autoConnect: false });
  rutaActual: string = '';
  searchTerm: string = '';
  searchResults: any[] = [];
  showResults: boolean = false;
  isNavbarCollapsed = false;

  // Añadir Subject para implementar debounce
  private searchSubject = new Subject<string>();

  toggleNavbar(): void {
    this.isNavbarCollapsed = !this.isNavbarCollapsed;
    this.showResults = false;
  }

  @HostListener('document:keydown.escape')
  closeNavbar(): void {
    this.isNavbarCollapsed = false;
    this.showResults = false;
    this.op_cart = false;
  }

  @HostListener('window:resize')
  onResize(): void {
    if (window.innerWidth >= 992) this.isNavbarCollapsed = false;
  }

  ngOnDestroy(): void {
    this.socket.disconnect();
    this.searchSubject.complete();
    this.routeChanges.unsubscribe();
  }

  private readonly routeChanges;

  constructor(private clienteService: ClienteService, private router: Router) {
    this.url = GLOBAL.url;
    this.routeChanges = this.router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) {
        this.rutaActual = event.url;
        this.closeNavbar();
      }
    });
  }


  ngOnInit(): void {
    this.nombres = localStorage.getItem('nombres');
    this.usuarioid = localStorage.getItem('usuarioid');

    // Cargar categorías y configurar búsqueda independientemente del inicio de sesión
    this.obtenerCategorias();
    this.configurarBusqueda();


    if (!this.usuarioid) return;
    this.socket.on('new-carrito', () => this.cargarCarritoUsuario());
    this.socket.connect();
    this.cargarCarritoUsuario();
  }

  // Nuevo método para configurar la funcionalidad de búsqueda
  configurarBusqueda(): void {
    this.searchSubject.pipe(
      debounceTime(300),
      distinctUntilChanged()
    ).subscribe(term => {
      if (term.length >= 2) {
          this.buscarProductos(term);
      } else {
          this.searchResults = [];
          this.showResults = false;
      }
    });
  }

  // Nuevo método para cargar el carrito del usuario
  cargarCarritoUsuario(): void {
    if (!this.usuarioid || this.usuarioid === 'null' || this.usuarioid === 'undefined') {
      return;
    }
    
    this.guardarCarritoEnLocalStorage();
  
    this.clienteService.obtenerCarritoCliente(this.usuarioid).subscribe({
        next: (response) => {
            this.carrito_arr = response;
            this.calcular_carrito();
            this.guardarCarritoEnLocalStorage();
        },
        error: (error) => {
            console.error('Error al obtener el carrito:');
        }
    });

  }

  onSearch(event: any) {
    const term = event.target.value;
    this.searchSubject.next(term);
  }
  
  buscarProductos(termino: string) {
      this.clienteService.buscarProductos(termino).subscribe(
          response => {
              this.searchResults = response;
              this.showResults = true;
          },
          error => {
              console.error('Error en la búsqueda:');
          }
      );
  }
  
  hideResults() {
      setTimeout(() => {
          this.showResults = false;
      }, 200);
  }

  
  get isAuthenticated(): boolean {
    return !!sessionMarker();
  }

  async logout(): Promise<void> {
    try {
      await signOut();
      this.nombres = null;
      await this.router.navigate(['/login']);
    } catch { iziToast.error({ message: 'No se pudo cerrar la sesión. Inténtalo otra vez.' }); }
  }

  obtenerCategorias(): void {
    this.clienteService.obtenerCategorias().subscribe(
      (data: any) => {
        // Asegúrate de que data sea un array
        this.categorias = Array.isArray(data) ? data : Object.values(data);
      },
      error => {
        console.error('Error al obtener las categorías');
      }
    );
  }

  op_modalcart(): void {
    if (this.rutaActual === '/carrito') {
      return;
    }
    this.op_cart = !this.op_cart;
    this.isNavbarCollapsed = false;
  }


  decrementarCantidad(item: any): void {
    if (item.cantidad > 1) {
      item.cantidad -= 1;
      this.clienteService.decrementarCantidadCarrito(item.carritoid).subscribe(
        response => {
          this.calcular_carrito();
          this.guardarCarritoEnLocalStorage();
        },
        error => {
          item.cantidad += 1; // Revertir el decremento en caso de error
          console.error('Error al decrementar cantidad');
        }
      );
    }
  }

  guardarCarritoEnLocalStorage(): void {
    localStorage.setItem('carrito', JSON.stringify(this.carrito_arr));
  }

  cargarCarritoDesdeLocalStorage(): void {
    const carritoGuardado = localStorage.getItem('carrito');
    if (carritoGuardado) {
      this.carrito_arr = JSON.parse(carritoGuardado);
      this.calcular_carrito();  // Recalcular el subtotal después de cargar el carrito
    }
  }

  calcular_carrito(): void {
    this.subtotal = this.carrito_arr.reduce((acc, item) => acc + parseFloat(item.precio_carrito) * item.cantidad, 0).toFixed(2);
  }

  eliminar_item(id: any): void {
    this.clienteService.eliminarCarritoCliente(id).subscribe(
      response => {
        iziToast.show({
          title: 'Success',
          titleColor: '#1DC74C',
          color: '#FFF',
          class: 'text-success',
          position: 'topRight',
          message: 'Se quito el producto correctamente',
        });
        this.calcular_carrito();  // Recalcular el subtotal después de eliminar un producto
        this.guardarCarritoEnLocalStorage();
      }
    );
  }

  incrementarCantidad(item: any): void {
    if (item.cantidad >= item.stock) {
      iziToast.show({
        title: 'Error',
        titleColor: '#FF0000',
        color: '#FFF',
        class: 'text-danger',
        position: 'topRight',
        message: 'No hay más stock disponible'
      });
      return;
    }
  
    item.cantidad += 1;
    this.clienteService.incrementarCantidadCarrito(item.carritoid).subscribe(
      response => {
        this.calcular_carrito();
        this.guardarCarritoEnLocalStorage();
      },
      error => {
        item.cantidad -= 1; // Revertir el incremento en caso de error
        console.error('Error al incrementar cantidad');
      }
    );
  }

  
}
