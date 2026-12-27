import { Component, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, exhaustMap, merge, of, Subject, timer, timeout } from 'rxjs';
import { GLOBAL } from '../../services/GLOBAL';

interface Activity {
  time:string; event:string; title:string; alert:boolean; count?:number; actor?:number; status?:number;
}
interface Snapshot {
  health: {
    time:string; disk:number|null; memory:number|null; redis:boolean|null; postgres:boolean;
    backup:{ state:'ok'|'missing'|'invalid'|'off'|'stale'; time?:string; inspected?:boolean;
      external?:'verified'|'off'|'failed'; candidates?:number };
  } | null;
  events:Activity[];
}

@Component({
  selector:'app-security-panel', standalone:false,
  templateUrl:'./security-panel.component.html', styleUrls:['./security-panel.component.css']
})
export class SecurityPanelComponent {
  private http = inject(HttpClient);
  readonly refresh = new Subject<void>();
  readonly data = signal<Snapshot|null|undefined>(undefined);
  readonly filter = signal('all');
  readonly states = {ok:'Vigente', missing:'Sin registro', invalid:'Registro inválido', off:'Sin configurar', stale:'Vencido'};
  constructor() {
    merge(timer(0,60000),this.refresh).pipe(
      exhaustMap(() => this.http.get<Snapshot>(GLOBAL.url+'admin/seguridad/estado')
        .pipe(timeout(12000),catchError(() => of(null)))),
      takeUntilDestroyed()
    ).subscribe(value => this.data.set(value));
  }
  visible(events:Activity[]) {
    return events.filter(e => this.filter()==='all' || (this.filter()==='alerts' ? e.alert : e.event==='admin_operation'));
  }
}
