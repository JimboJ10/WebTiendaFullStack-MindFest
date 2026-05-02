import { Injectable } from '@angular/core';
import { CanActivate, Router, ActivatedRouteSnapshot } from '@angular/router';

declare var iziToast: any;

@Injectable({
  providedIn: 'root'
})
export class RoleGuard implements CanActivate {

  constructor(private router: Router) { }

  canActivate(route: ActivatedRouteSnapshot): boolean {
    const token = localStorage.getItem('token');
    
    if (!token) {
      this.router.navigate(['/login']);
      return false;
    }

    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      const userRole = payload.rol || payload.tipo_usuario;
      const requiredRoles = route.data['roles'] as Array<string>;

      if (requiredRoles && requiredRoles.includes(userRole)) {
        return true;
      }

      // Redirección según rol
      if (userRole === 'Encargado de Compras') {
        this.router.navigate(['/panel/proveedores']);
      } else if (userRole === 'Admin') {
        this.router.navigate(['/dashboard']);
      } else {
        this.router.navigate(['/login']);
      }

      iziToast.error({
        title: 'Acceso Denegado',
        message: 'No tienes permisos para acceder a esta sección',
        position: 'topRight'
      });

      return false;
    } catch (error) {
      console.error('Error al verificar rol:', error);
      this.router.navigate(['/login']);
      return false;
    }
  }
}