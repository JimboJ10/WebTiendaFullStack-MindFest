import { APP_INITIALIZER, Injectable } from '@angular/core';
import { HttpInterceptor, HttpRequest, HttpHandler, HttpEvent, HttpResponse } from '@angular/common/http';
import { Observable, tap, catchError, from, switchMap, throwError, finalize } from 'rxjs';
import { challengeFrom, OperationConfirmation } from './operation-confirmation';
import { GLOBAL } from './services/GLOBAL';
import { notifySessionChange, watchSession } from '../../../shared/session-sync';

const api = new URL(GLOBAL.url);
const headers = { 'X-MindFest': 'admin' };
interface Profile {
  requiresEnrollment?: boolean;
  usuarioid: number;
  nombres: string;
  apellidos: string;
  email: string;
  rol: string;
  tipo_usuario: string;
  empleadoid?: number;
}
let user: Profile | null = null;

// Datos de presentación. El navegador gestiona la cookie y la API decide los permisos.
export function sessionProfile(): Profile {
  if (!user) throw new Error('Sesión no disponible');
  return user;
}

// Compatibilidad con componentes que aún pasan una referencia de sesión a sus servicios.
export function sessionMarker(): string | null {
  return user ? String(user.usuarioid) : null;
}

function remember(value: Profile | null): void {
  user = value;
  for (const key of ['token', 'authToken', 'usuarioid', 'nombres', 'email', 'rol']) {
    localStorage.removeItem(key);
  }
  if (user) {
    for (const key of ['usuarioid', 'nombres', 'email', 'rol'] as const) {
      localStorage.setItem(key, String(user[key] ?? ''));
    }
  } else {
    localStorage.removeItem('carrito');
  }
}

async function readSession(): Promise<Profile | null> {
  const response = await fetch(new URL('session', api), {
    credentials: 'include', headers, cache: 'no-store', signal: AbortSignal.timeout(8000)
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('No se pudo consultar la sesión');
  return (await response.json()).usuario;
}

async function restore(): Promise<void> {
  sessionStorage.removeItem('temp_password');
  if (sessionStorage.getItem('loginTemporal')?.includes('"password"')) {
    sessionStorage.removeItem('loginTemporal');
  }
  try { remember(await readSession()); } catch { remember(null); }
  watchSession(() => user, readSession, () => {
    // No borrar el almacenamiento compartido de una cuenta recién iniciada.
    user = null;
    sessionStorage.removeItem('loginTemporal');
    sessionStorage.removeItem('temp_email');
    location.replace('/login');
  });
}

export const initializeSession = { provide: APP_INITIALIZER, useValue: restore, multi: true };

export async function signOut(all = false): Promise<void> {
  const response = await fetch(new URL(all ? 'logout-all' : 'logout', api), { method: 'POST', credentials: 'include', headers });
  if (!response.ok) throw new Error('No se pudo cerrar la sesión');
  remember(null);
  localStorage.clear();
  sessionStorage.removeItem('loginTemporal');
  sessionStorage.removeItem('temp_email');
  notifySessionChange();
}

@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  constructor(private confirmation: OperationConfirmation) {}

  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    const url = new URL(req.url, location.origin);
    if (url.origin !== api.origin) return next.handle(req);
    const request = req.clone({
      withCredentials: true,
      headers: req.headers.delete('Authorization').set('X-MindFest', headers['X-MindFest'])
    });
    const login = ['/login', '/login-cliente'].includes(url.pathname);
    return next.handle(request).pipe(catchError(err => {
      const challenge = challengeFrom(err);
      if (!challenge) return throwError(() => err);
      // Solo se repite el 428 emitido antes de ejecutar el controlador.
      return from(this.confirmation.request(challenge)).pipe(
        switchMap(proof => next.handle(request.clone({ setHeaders: { 'X-MindFest-Confirmation': proof } }))),
        finalize(() => {
          if (this.confirmation.operation() === challenge) this.confirmation.cancel();
        })
      );
    }), tap({
      next: event => {
        if (url.pathname === '/2fa/cambiar-estado' && event instanceof HttpResponse && event.body?.success && user) {
          user.requiresEnrollment = false;
        }
        if (login && event instanceof HttpResponse && event.body?.success) {
          remember(event.body.usuario);
          notifySessionChange();
        }
      },
      error: err => {
        if (err.status === 401 && !login && user) {
          remember(null);
          notifySessionChange();
          location.replace('/login');
        }
      }
    }));
  }
}
