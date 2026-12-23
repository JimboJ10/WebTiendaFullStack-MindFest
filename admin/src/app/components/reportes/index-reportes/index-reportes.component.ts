import { sessionMarker } from '../../../auth.interceptor';
import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ReportesService } from '../../../services/reportes.service';

declare var iziToast: any;

@Component({
  standalone: false,
  selector: 'app-index-reportes',
  templateUrl: './index-reportes.component.html',
  styleUrls: ['./index-reportes.component.css']
})
export class IndexReportesComponent implements OnInit {

  public token: string;
  public dashboard: any = {};
  public load_dashboard = true;
  public periodo_seleccionado = 30;

  constructor(
    private _reportesService: ReportesService,
    private _router: Router
  ) {
    this.token = sessionMarker() || '';
  }

  ngOnInit(): void {
    this.cargar_dashboard();
    this.aplicar_animaciones();
  }

  cargar_dashboard() {
    this.load_dashboard = true;
    this._reportesService.dashboard_reportes(this.periodo_seleccionado.toString(), this.token).subscribe(
      response => {
        this.dashboard = response;
        this.load_dashboard = false;
        
        iziToast.success({
          title: 'Dashboard actualizado',
          message: `Datos de los últimos ${this.periodo_seleccionado} días cargados`,
          position: 'topRight',
          timeout: 3000
        });
      },
      error => {

        this.load_dashboard = false;
        iziToast.error({
          title: 'Error',
          message: 'Error al cargar el dashboard de reportes',
          position: 'topRight'
        });
      }
    );
  }

  cambiar_periodo() {
    iziToast.info({
      title: 'Actualizando datos',
      message: `Cargando información de los últimos ${this.periodo_seleccionado} días...`,
      position: 'topRight',
      timeout: 2000
    });
    this.cargar_dashboard();
  }

  navegar_a(ruta: string) {
    this._router.navigate([ruta]);
  }

  private aplicar_animaciones() {
    // Aplicar animaciones escalonadas a los elementos
    setTimeout(() => {
      const elementos = document.querySelectorAll('.fade-in-up');
      elementos.forEach((elemento, index) => {
        setTimeout(() => {
          elemento.classList.add('visible');
        }, index * 100);
      });
    }, 100);
  }
}