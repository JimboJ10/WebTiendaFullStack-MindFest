import { sessionMarker, sessionProfile } from '../auth.interceptor';
import { Injectable } from '@angular/core';
import { CanActivate, Router } from '@angular/router';
import { ClienteService } from '../services/cliente.service';

@Injectable({
  providedIn: 'root'
})

export class LoginGuard implements CanActivate {

  constructor(private clienteService: ClienteService, private router: Router) { }

  canActivate(): boolean {
    const token = sessionMarker();
    if (token) {
      const payload = sessionProfile();
      if (payload.rol === 'Cliente') {
        this.router.navigate(['/inicio']);
        return false;
      }
    }
    return true;
  }
}
