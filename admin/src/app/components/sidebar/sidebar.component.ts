import { Component, HostListener, OnInit } from '@angular/core';
import { Router } from '@angular/router';

@Component({
  selector: 'app-sidebar',
  templateUrl: './sidebar.component.html',
  styleUrls: ['./sidebar.component.css']
})
export class SidebarComponent implements OnInit {

  menuOpen = false;

  @HostListener('document:keydown.escape')
  closeMenu(): void {
    this.menuOpen = false;
  }

  @HostListener('window:resize')
  onResize(): void {
    if (window.innerWidth >= 992) this.closeMenu();
  }

  onMenuClick(event: MouseEvent): void {
    if ((event.target as Element).closest('a, button')) this.closeMenu();
  }

  public usuario: any = {};
  public token: string | null = null;
  public userRole: string = '';

  constructor(private router: Router) {}

  ngOnInit(): void {
    this.cargar_usuario();
  }

  cargar_usuario(): void {
    this.token = localStorage.getItem('token');
    this.userRole = localStorage.getItem('rol') || '';
    
    if (this.token) {
      try {
        // Decodificar el token para obtener información del usuario
        const payload = JSON.parse(atob(this.token.split('.')[1]));
        this.usuario = {
          nombres: payload.nombres || 'Usuario',
          apellidos: payload.apellidos || '',
          email: payload.email || '',
          rol: payload.rol || this.userRole || 'Usuario',
          tipo_usuario: payload.tipo_usuario || 'Cliente'
        };
        
        // Asegurar que el rol esté actualizado
        this.userRole = this.usuario.rol;
        
        console.log('👤 Usuario cargado en sidebar:', this.usuario);
        console.log('🔐 Rol del usuario:', this.userRole);
      } catch (error) {
        console.error('❌ Error al decodificar token:', error);
        this.usuario = { nombres: 'Usuario', apellidos: '' };
      }
    }
  }

  // Verificar si el usuario tiene acceso a una sección específica
  hasAccess(section: string): boolean {
    // Admin tiene acceso a todo
    if (this.userRole === 'Admin') {
      return true;
    }
    
    // Encargado de Compras tiene acceso a proveedores, órdenes de compra y 2FA
    if (this.userRole === 'Encargado de Compras') {
      const allowedSections = ['proveedores', 'ordenes-compra', '2fa'];
      return allowedSections.includes(section);
    }
    
    // Otros roles no tienen acceso por defecto
    return false;
  }

  // Verificar si debe mostrar una sección completa
  showSection(section: string): boolean {
    switch (section) {
      case 'dashboard':
        return this.hasAccess('dashboard');
      
      case 'comercial':
        return this.hasAccess('clientes') || 
               this.hasAccess('productos') || 
               this.hasAccess('proveedores') || 
               this.hasAccess('ordenes-compra');
      
      case 'ventas':
        return this.hasAccess('ventas') || this.hasAccess('promociones');
      
      case 'finanzas':
        return this.hasAccess('finanzas') || this.hasAccess('reportes');
      
      case 'rrhh':
        return this.hasAccess('empleados');
      
      case 'configuracion':
        return this.hasAccess('configuracion');
      
      default:
        return false;
    }
  }

  // Verificar si puede acceder a configuración 2FA
  canAccess2FA(): boolean {
    return this.userRole === 'Admin' || this.userRole === 'Encargado de Compras';
  }

  obtener_nombre_completo(): string {
    if (this.usuario.nombres && this.usuario.apellidos) {
      return `${this.usuario.nombres} ${this.usuario.apellidos}`;
    }
    return this.usuario.nombres || 'Usuario';
  }

  obtener_iniciales(): string {
    const nombres = this.usuario.nombres || 'U';
    const apellidos = this.usuario.apellidos || '';
    
    if (apellidos) {
      return `${nombres.charAt(0)}${apellidos.charAt(0)}`.toUpperCase();
    }
    return nombres.substring(0, 2).toUpperCase();
  }

  cerrarSesion(): void {
    localStorage.clear();
    this.router.navigate(['/login']);
  }

  ir_a_configuracion_2fa(): void {
    // Admin y Encargado de Compras pueden acceder a configuración 2FA
    if (this.canAccess2FA()) {
      this.router.navigate(['/panel/configuracion-2fa']);
    } else {
      this.router.navigate(['/cambiar-password']);
    }
  }
}