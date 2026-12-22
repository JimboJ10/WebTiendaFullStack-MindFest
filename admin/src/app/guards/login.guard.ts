import { sessionMarker, sessionProfile } from '../auth.interceptor';
import { Injectable } from '@angular/core';
import { CanActivate, Router } from '@angular/router';
import { AdminService } from '../services/admin.service';

@Injectable({
  providedIn: 'root'
})
export class LoginGuard implements CanActivate {

  constructor(private adminService: AdminService, private router: Router) { }

  canActivate(): boolean {
    const token = sessionMarker();
    if (token) {
      const payload = sessionProfile();
      if (payload.rol === 'Admin') {
        this.router.navigate(['/dashboard']);
        return false;
      }
    }
    return true;
  }
}
