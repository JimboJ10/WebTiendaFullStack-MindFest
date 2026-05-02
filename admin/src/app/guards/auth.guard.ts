import { Injectable } from '@angular/core';
import { CanActivate, Router, ActivatedRouteSnapshot } from '@angular/router';

declare var iziToast: any;

@Injectable({
  providedIn: 'root'
})
export class AuthGuard implements CanActivate {

  constructor(private router: Router) { }

  canActivate(route: ActivatedRouteSnapshot): boolean {
    const token = localStorage.getItem('token');
    
    if (!token) {
      this.router.navigate(['/login']);
      return false;
    }

    try {
      // Decodificar el token para verificar validez y rol
      const payload = JSON.parse(atob(token.split('.')[1]));
      
      // Verificar expiración
      const currentTime = Math.floor(Date.now() / 1000);
      if (payload.exp && payload.exp < currentTime) {
        iziToast.error({
          title: 'Sesión Expirada',
          message: 'Tu sesión ha expirado. Por favor, inicia sesión nuevamente.',
          position: 'topRight'
        });
        localStorage.clear();
        this.router.navigate(['/login']);
        return false;
      }
      
      const userRole = payload.rol || payload.tipo_usuario;
      const currentPath = route.routeConfig?.path || '';
      const fullPath = route.pathFromRoot.map(r => r.routeConfig?.path).filter(p => p).join('/');

      console.log('🔐 Verificando acceso:', { userRole, currentPath, fullPath });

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
      console.error('Error al decodificar token:', error);
      localStorage.clear();
      this.router.navigate(['/login']);
      return false;
    }
  }
}