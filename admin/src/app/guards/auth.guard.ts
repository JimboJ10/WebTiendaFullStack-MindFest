import { sessionMarker, sessionProfile } from '../auth.interceptor';
import { Injectable } from '@angular/core';
import { CanActivate, Router, ActivatedRouteSnapshot } from '@angular/router';

declare var iziToast: any;

@Injectable({
  providedIn: 'root'
})
export class AuthGuard implements CanActivate {

  constructor(private router: Router) { }

  canActivate(route: ActivatedRouteSnapshot): boolean {
    const token = sessionMarker();
    
    if (!token) {
      this.router.navigate(['/login']);
      return false;
    }

    try {

      const payload = sessionProfile();

      const userRole = payload.rol || payload.tipo_usuario;
      const currentPath = route.routeConfig?.path || '';
      const fullPath = route.pathFromRoot.map(r => r.routeConfig?.path).filter(p => p).join('/');

      if (payload.requiresEnrollment && currentPath !== 'configuracion-2fa') {
        this.router.navigate(['/panel/configuracion-2fa']);
        return false;
      }
      // ✅ ADMIN: Acceso completo
      if (userRole === 'Admin') {
        return true;
      }
      
      // ✅ ENCARGADO DE COMPRAS: Solo proveedores y órdenes de compra
      if (userRole === 'Encargado de Compras') {
        const allowedPaths = [
          'proveedores',
          'proveedores/registro',
          'proveedores/editar/:id',
          'proveedores/:id',
          'proveedores/productos/:id',
          'ordenes-compra',
          'ordenes-compra/registro', 
          'ordenes-compra/editar/:id',
          'ordenes-compra/:id',
          'ordenes-compra/recibir/:id',
          'configuracion-2fa',
          'cambiar-password'
        ];

        // Verificar si la ruta actual está permitida
        const isAllowed = allowedPaths.some(allowedPath => {
          if (allowedPath.includes(':id')) {
            const regex = new RegExp('^' + allowedPath.replace(':id', '[^/]+') + '$');
            return regex.test(currentPath) || regex.test(fullPath);
          }
          return currentPath === allowedPath || fullPath.includes(allowedPath);
        });

        if (isAllowed) {
          return true;
        } else {
          iziToast.warning({
            title: 'Acceso Restringido',
            message: 'Solo puedes acceder a la gestión de proveedores y órdenes de compra',
            position: 'topRight'
          });
          this.router.navigate(['/panel/proveedores']);
          return false;
        }
      }
      
      // ❌ Otros roles no permitidos
      iziToast.error({
        title: 'Acceso Denegado',
        message: 'No tienes permisos para acceder al panel administrativo',
        position: 'topRight'
      });
      this.router.navigate(['/login']);
      return false;
      
    } catch (error) {
      console.error('Error al decodificar token:');
      localStorage.clear();
      this.router.navigate(['/login']);
      return false;
    }
  }
}
