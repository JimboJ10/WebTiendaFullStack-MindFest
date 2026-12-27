import { sessionMarker, sessionProfile } from '../../auth.interceptor';
import { Component, OnInit, OnDestroy } from '@angular/core';
import { AdminService } from '../../services/admin.service';
import { DashboardService } from '../../services/dashboard.service';
import { AlertasService } from '../../services/alertas.service';
import { Router } from '@angular/router';
import { GLOBAL } from '../../services/GLOBAL';
import {
  ArcElement, BarController, BarElement, CategoryScale, Chart, DoughnutController,
  Filler, Legend, LinearScale, LineController, LineElement, PointElement, Title, Tooltip
} from 'chart.js';

// Solo se usan gráficos de líneas, barras y anillos en el panel.
Chart.register(
  LineController, BarController, DoughnutController, LineElement, PointElement,
  BarElement, ArcElement, CategoryScale, LinearScale, Filler, Legend, Title, Tooltip
);

declare var iziToast: any;
declare var $: any;

@Component({
  standalone: false,
  selector: 'app-dashboard',
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.css']
})
export class DashboardComponent implements OnInit, OnDestroy {

  // ======================== VARIABLES EXISTENTES (tu código) ========================
  private chart: Chart | undefined;
  total_ganancia = 0;
  total_mes = 0;
  total_mes_anterior = 0;
  count_ventas = 0;
  monthlyData: any[] = [];
  selectedYear: number = new Date().getFullYear();
  availableYears: number[] = [];

  // ======================== NUEVAS VARIABLES (métricas adicionales) ========================
  public token: string | null;
  public load_data = true;
  public usuario: any = {};
  public url: string;

  // Métricas generales nuevas
  public metricas_generales: any = {
    ventas: {},
    productos: {},
    usuarios: {},
    top_productos: []
  };

  // Datos para nuevos gráficos
  public datos_grafico_ventas: any[] = [];
  public productos_mas_vendidos: any[] = [];
  public categorias_mas_vendidas: any[] = [];
  public actividad_reciente: any[] = [];

  // Alertas y productos con stock bajo
  public productos_stock_bajo: any[] = [];
  public resumen_hoy: any = {};

  // Configuración de períodos para nuevos gráficos
  public periodo_seleccionado = 'mes';
  public auto_refresh = false;
  public refresh_interval: any;

  // Nuevos gráficos
  public chart_categorias: any;
  public chart_productos: any;
  public chart_actividad: any;

  // Estados de carga
  public loading_metricas = false;
  public loading_graficos = false;
  public loading_resumen = false;

  // Configuración de períodos
  public periodos_disponibles = [
    { value: 'dia', label: 'Últimos 7 días', icon: 'fa-calendar-day' },
    { value: 'semana', label: 'Últimas 8 semanas', icon: 'fa-calendar-week' },
    { value: 'mes', label: 'Últimos 12 meses', icon: 'fa-calendar-alt' },
    { value: 'año', label: 'Por años', icon: 'fa-calendar' }
  ];

  constructor(
    private adminService: AdminService,
    private _dashboardService: DashboardService,
    private _alertasService: AlertasService,
    private _router: Router
  ) {
    // Tu código existente para años
    const currentYear = new Date().getFullYear();
    for (let year = 2024; year <= currentYear; year++) {
      this.availableYears.push(year);
    }

    // Nuevas inicializaciones
    this.token = sessionMarker();
    this.usuario = sessionMarker() ? sessionProfile() : {};
    this.url = GLOBAL.url;
  }

  ngOnInit(): void {
    
    if (this.token) {
      // Cargar datos existentes
      this.loadData();
      
      // Cargar nuevas métricas
      this.cargar_metricas_adicionales();
    }
  }

  ngOnDestroy(): void {
    if (this.refresh_interval) {
      clearInterval(this.refresh_interval);
    }
    
    // Destruir gráficos para evitar memory leaks
    this.destruir_todos_los_graficos();
  }

  // ======================== TU CÓDIGO EXISTENTE (mantenido) ========================
  
  loadData() {
    this.adminService.getKpiGananciasMensuales(this.selectedYear).subscribe((data: any) => {
      this.total_ganancia = data.total_ganancia;
      this.total_mes = data.total_mes;
      this.total_mes_anterior = data.total_mes_anterior;
      this.count_ventas = data.count_ventas;
      this.monthlyData = data.monthlyData;
      this.renderChart();
    }, error => {
      console.error('Error cargando KPIs:');
      this.mostrar_error('Error al cargar métricas anuales');
    });
  }

  onImageError(event: any) {
    console.error('Image not found:');
    // Establecer imagen por defecto
    event.target.src = 'assets/img/01.jpg';
  }


  onYearChange(year: number) {
    this.selectedYear = year;
    this.loadData();
  }

  renderChart() {
    const labels = this.monthlyData.map(item => {
      const date = new Date(item.mes);
      return date.toLocaleString('default', { month: 'long' });
    });

    const data = this.monthlyData.map(item => item.total_mes);

    var canvas = <HTMLCanvasElement> document.getElementById('myChart');
    if (!canvas) return;
    
    var ctx: any = canvas.getContext('2d');

    // Destruir el gráfico anterior si existe
    if (this.chart) {
      this.chart.destroy();
    }

    this.chart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: labels,
        datasets: [{
          label: `Ventas Mensuales ${this.selectedYear}`,
          data: data,
          backgroundColor: 'rgba(54, 162, 235, 0.2)',
          borderColor: 'rgba(54, 162, 235, 1)',
          borderWidth: 3,
          fill: true,
          tension: 0.4
        }]
      },
      options: {
        responsive: true,
        scales: {
          y: {
            beginAtZero: true,
            title: {
              display: true,
              text: 'Ingresos ($)'
            }
          }
        },
        plugins: {
          legend: {
            position: 'top',
          },
          title: {
            display: true,
            text: `Evolución de Ventas Anuales - ${this.selectedYear}`
          }
        }
      }
    });
  }

  // ======================== NUEVAS FUNCIONALIDADES ========================

  cargar_metricas_adicionales(): void {
    this.load_data = true;

    Promise.all([
      this.cargar_metricas_generales(),
      this.cargar_productos_mas_vendidos(),
      this.cargar_categorias_mas_vendidas(),
      this.cargar_productos_stock_bajo(),
      this.cargar_resumen_hoy(),
      this.cargar_actividad_reciente()
    ]).then(() => {
      this.load_data = false;
      
      // Crear gráficos adicionales después de cargar datos
      setTimeout(() => {
        this.crear_graficos_adicionales();
      }, 500);
    }).catch(error => {
      this.load_data = false;
      console.error('❌ Error al cargar métricas adicionales:');
      this.mostrar_error('Error al cargar algunas métricas');
    });
  }

  cargar_metricas_generales(): Promise<any> {
    return new Promise((resolve, reject) => {
      this.loading_metricas = true;
      this._dashboardService.obtener_metricas_generales(this.token!).subscribe(
        response => {
          this.metricas_generales = response;
          this.loading_metricas = false;
          resolve(response);
        },
        error => {
          this.loading_metricas = false;
          console.error('❌ Error métricas generales:');
          reject(error);
        }
      );
    });
  }

  cargar_productos_mas_vendidos(): Promise<any> {
    return new Promise((resolve, reject) => {
      this._dashboardService.obtener_productos_mas_vendidos(8, this.token!).subscribe(
        response => {
          this.productos_mas_vendidos = response;
          resolve(response);
        },
        error => {
          console.error('❌ Error productos más vendidos:');
          reject(error);
        }
      );
    });
  }

  cargar_categorias_mas_vendidas(): Promise<any> {
    return new Promise((resolve, reject) => {
      this._dashboardService.obtener_categorias_mas_vendidas(this.token!).subscribe(
        response => {
          this.categorias_mas_vendidas = response;
          resolve(response);
        },
        error => {
          console.error('❌ Error categorías más vendidas:');
          reject(error);
        }
      );
    });
  }

  cargar_actividad_reciente(): Promise<any> {
    return new Promise((resolve, reject) => {
      this._dashboardService.obtener_actividad_reciente(10, this.token!).subscribe(
        response => {
          this.actividad_reciente = response;
          resolve(response);
        },
        error => {
          console.error('❌ Error actividad reciente:');
          reject(error);
        }
      );
    });
  }

  cargar_productos_stock_bajo(): Promise<any> {
    return new Promise((resolve, reject) => {
      
      this._dashboardService.verificar_stock_minimo(this.token!).subscribe(
        response => {
          
          if (response && response.productos_stock_bajo) {
            this.productos_stock_bajo = response.productos_stock_bajo;
            // Procesar alertas de stock bajo
            if (this.productos_stock_bajo.length > 0) {
              this._alertasService.procesar_alertas_stock_desde_dashboard(this.productos_stock_bajo);
            }
          } else {
            this.productos_stock_bajo = [];
          }
          
          resolve(response);
        },
        error => {
          console.error('❌ Error productos stock bajo dashboard:');
          this.productos_stock_bajo = [];
          reject(error);
        }
      );
    });
  }

  // Método para forzar sincronización
  sincronizar_alertas_stock(): void {
    
    this._alertasService.verificar_stock_minimo(this.token!).subscribe(
      response => {
        if (response && response.productos_stock_bajo) {
          this.productos_stock_bajo = response.productos_stock_bajo;
        }
      },
      error => {
        console.error('❌ Error sincronizando alertas:');
      }
    );
  }
  
  // Método para refrescar solo alertas de stock
  refrescar_alertas_stock(): void {
    this.cargar_productos_stock_bajo().then(() => {
      iziToast.success({
        title: 'Actualizado',
        message: `Stock verificado: ${this.productos_stock_bajo.length} alertas encontradas`,
        position: 'topRight'
      });
    });
  }

  cargar_resumen_hoy(): Promise<any> {
    return new Promise((resolve, reject) => {
      this.loading_resumen = true;
      this._dashboardService.obtener_resumen_ventas_hoy(this.token!).subscribe(
        response => {
          this.resumen_hoy = response;
          this.loading_resumen = false;
          resolve(response);
        },
        error => {
          this.loading_resumen = false;
          console.error('❌ Error resumen de hoy:');
          reject(error);
        }
      );
    });
  }

  // ======================== NUEVOS GRÁFICOS ========================

  crear_graficos_adicionales(): void {
    this.crear_grafico_categorias();
    this.crear_grafico_productos_vendidos();
  }

  crear_grafico_categorias(): void {
    const ctx = document.getElementById('chartCategorias') as HTMLCanvasElement;
    if (!ctx || !this.categorias_mas_vendidas.length) return;
  
    this.destruir_grafico('chart_categorias');

    const coloresCategoria = [
      '#FF6384', // Rosa vibrante
      '#36A2EB', // Azul cielo
      '#FFCE56', // Amarillo dorado
      '#4BC0C0', // Turquesa
      '#9966FF', // Púrpura
      '#FF9F40', // Naranja
      '#FF6384', // Rosa coral
      '#C9CBCF', // Gris platino
      '#4BC0C0', // Verde agua
      '#FF6384'  // Rosa salmón
    ];
  
    const gradientes = coloresCategoria.map(color => {
      const gradient = ctx.getContext('2d')!.createLinearGradient(0, 0, 0, 300);
      gradient.addColorStop(0, color);
      gradient.addColorStop(1, color + '80');
      return gradient;
    });
  
    this.chart_categorias = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: this.categorias_mas_vendidas.map(c => c.nombrecategoria),
        datasets: [{
          data: this.categorias_mas_vendidas.map(c => parseInt(c.total_ventas)),
          backgroundColor: gradientes.slice(0, this.categorias_mas_vendidas.length),
          borderColor: coloresCategoria.slice(0, this.categorias_mas_vendidas.length),
          borderWidth: 3,
          hoverBorderWidth: 5,
          hoverOffset: 10 // Efecto hover más pronunciado
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              padding: 20,
              font: {
                size: 12,
                weight: 600
              },
              usePointStyle: true,
              pointStyle: 'circle'
            }
          },
          title: {
            display: true,
            text: 'Ventas por Categoría (Último mes)',
            font: {
              size: 16,
              weight: 'bold'
            },
            padding: 20
          },
          tooltip: {
            backgroundColor: 'rgba(0,0,0,0.8)',
            titleColor: '#fff',
            bodyColor: '#fff',
            borderColor: '#fff',
            borderWidth: 1,
            cornerRadius: 8,
            displayColors: true,
            callbacks: {
              label: function(context: any) {
                const categoria = context.label;
                const ventas = context.parsed;
                const total = context.dataset.data.reduce((a: number, b: number) => a + b, 0);
                const porcentaje = ((ventas / total) * 100).toFixed(1);
                return `${categoria}: ${ventas} ventas (${porcentaje}%)`;
              }
            }
          }
        },
        animation: {
          animateRotate: true,
          animateScale: true,
          duration: 1000
        }
      }
    });
  }

  crear_grafico_productos_vendidos(): void {
    const ctx = document.getElementById('chartProductos') as HTMLCanvasElement;
    if (!ctx || !this.productos_mas_vendidos.length) return;
  
    this.destruir_grafico('chart_productos');
  
    const productos = this.productos_mas_vendidos.slice(0, 6);
  
    const coloresBarras = [
      '#FF6B6B', // Rojo coral
      '#4ECDC4', // Turquesa
      '#45B7D1', // Azul cielo
      '#96CEB4', // Verde menta
      '#FFEAA7', // Amarillo suave
      '#DDA0DD'  // Ciruela
    ];
  
    // Crear gradientes para las barras
    const gradientesBarras = coloresBarras.map(color => {
      const gradient = ctx.getContext('2d')!.createLinearGradient(0, 0, 0, 300);
      gradient.addColorStop(0, color);
      gradient.addColorStop(1, color + '60'); // Más transparente en la parte inferior
      return gradient;
    });
  
    this.chart_productos = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: productos.map(p => this.truncar_texto_grafico(p.titulo, 15)),
        datasets: [{
          label: 'Unidades Vendidas',
          data: productos.map(p => parseInt(p.nventas)),
          backgroundColor: gradientesBarras.slice(0, productos.length),
          borderColor: coloresBarras.slice(0, productos.length),
          borderWidth: 2,
          borderRadius: 8, // Bordes redondeados
          borderSkipped: false,
          hoverBackgroundColor: coloresBarras.slice(0, productos.length),
          hoverBorderWidth: 3
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: {
            grid: {
              display: false
            },
            ticks: {
              font: {
                size: 11,
                weight: 600
              },
              maxRotation: 45,
              minRotation: 0
            }
          },
          y: {
            beginAtZero: true,
            border: {
              display: false
            },
            grid: {
              color: 'rgba(0,0,0,0.1)'
            },
            ticks: {
              font: {
                size: 12
              }
            },
            title: {
              display: true,
              text: 'Cantidad Vendida',
              font: {
                size: 13,
                weight: 'bold'
              }
            }
          }
        },
        plugins: {
          legend: {
            display: false
          },
          title: {
            display: true,
            text: 'Top 6 Productos Más Vendidos',
            font: {
              size: 16,
              weight: 'bold'
            },
            padding: 20
          },
          tooltip: {
            backgroundColor: 'rgba(0,0,0,0.8)',
            titleColor: '#fff',
            bodyColor: '#fff',
            borderColor: '#fff',
            borderWidth: 1,
            cornerRadius: 8,
            displayColors: true,
            callbacks: {
              title: function(context: any) {
                const index = context[0].dataIndex;
                return productos[index].titulo; // Título completo sin truncar
              },
              label: function(context: any) {
                const producto = productos[context.dataIndex];
                return [
                  `Ventas: ${context.parsed.y} unidades`,
                  `Precio: ${new Intl.NumberFormat('en-US', {
                    style: 'currency',
                    currency: 'USD'
                  }).format(producto.precio)}`,
                  `Stock actual: ${producto.stock} unidades`,
                  `Categoría: ${producto.nombrecategoria}`
                ];
              }
            }
          }
        },
        animation: {
          duration: 1500,
          easing: 'easeInOutQuart'
        },
        onHover: (event, activeElements) => {
          const canvas = event.native?.target as HTMLCanvasElement;
          if (canvas) {
            canvas.style.cursor = activeElements.length > 0 ? 'pointer' : 'default';
          }
        }
      }
    });
  }

truncar_texto_grafico(texto: string, limite: number): string {
  if (!texto) return '';
  
  if (texto.length <= limite) return texto;
  
  const textoCorto = texto.substring(0, limite);
  const ultimoEspacio = textoCorto.lastIndexOf(' ');
  
  if (ultimoEspacio > limite * 0.7) {
    return textoCorto.substring(0, ultimoEspacio) + '...';
  }
  
  return textoCorto + '...';
}

  destruir_grafico(nombreChart: string): void {
    if ((this as any)[nombreChart]) {
      (this as any)[nombreChart].destroy();
      (this as any)[nombreChart] = null;
    }
  }

  destruir_todos_los_graficos(): void {
    if (this.chart) {
      this.chart.destroy();
    }
    this.destruir_grafico('chart_categorias');
    this.destruir_grafico('chart_productos');
  }

  // ======================== NAVEGACIÓN (usando tus rutas) ========================

  ir_a_ventas(): void {
    this._router.navigate(['/panel/ventas']);
  }

  ir_a_productos(): void {
    this._router.navigate(['/panel/productos']);
  }

  ir_a_clientes(): void {
    this._router.navigate(['/panel/clientes']);
  }

  ir_a_producto(productoid: string): void {
    this._router.navigate(['/panel/productos', productoid]);
  }

  ir_a_reportes(): void {
    this._router.navigate(['/panel/reportes']);
  }

  ir_a_finanzas(): void {
    this._router.navigate(['/panel/finanzas']);
  }

  // ======================== UTILIDADES ========================

  formatear_moneda(valor: number): string {
    if (!valor) return '$0.00';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD'
    }).format(valor);
  }

  formatear_numero(valor: number): string {
    if (!valor) return '0';
    return new Intl.NumberFormat('es-ES').format(valor);
  }

  formatear_fecha(fecha: string): string {
    if (!fecha) return '';
    return new Date(fecha).toLocaleString('es-ES');
  }

  truncar_texto(texto: string, limite: number): string {
    if (!texto) return '';
    return texto.length > limite ? texto.substring(0, limite) + '...' : texto;
  }

  calcular_porcentaje_cambio(actual: number, anterior: number): number {
    if (!anterior || anterior === 0) return actual > 0 ? 100 : 0;
    return ((actual - anterior) / anterior) * 100;
  }

  obtener_color_cambio(porcentaje: number): string {
    if (porcentaje > 0) return 'text-success';
    if (porcentaje < 0) return 'text-danger';
    return 'text-muted';
  }

  obtener_icono_cambio(porcentaje: number): string {
    if (porcentaje > 0) return 'fas fa-arrow-up';
    if (porcentaje < 0) return 'fas fa-arrow-down';
    return 'fas fa-minus';
  }

  obtener_icono_actividad(tipo: string): string {
    const iconos: any = {
      'venta': 'fas fa-shopping-cart text-success',
      'usuario': 'fas fa-user-plus text-info',
      'producto': 'fas fa-box text-warning'
    };
    return iconos[tipo] || 'fas fa-info-circle text-muted';
  }

  obtener_nivel_stock(stock: number): { clase: string, texto: string } {
    if (stock === 0) return { clase: 'danger', texto: 'Sin stock' };
    if (stock <= 5) return { clase: 'warning', texto: 'Stock bajo' };
    if (stock <= 10) return { clase: 'info', texto: 'Stock medio' };
    return { clase: 'success', texto: 'Stock bueno' };
  }

  // ======================== AUTO REFRESH ========================

  toggle_auto_refresh(): void {
    this.auto_refresh = !this.auto_refresh;
    
    if (this.auto_refresh) {
      this.configurar_auto_refresh();
      iziToast.info({
        title: 'Auto-refresh',
        message: 'Activado - El dashboard se actualizará cada 5 minutos',
        position: 'topRight'
      });
    } else {
      if (this.refresh_interval) {
        clearInterval(this.refresh_interval);
      }
      iziToast.info({
        title: 'Auto-refresh',
        message: 'Desactivado',
        position: 'topRight'
      });
    }
  }

  configurar_auto_refresh(): void {
    this.refresh_interval = setInterval(() => {
      this.loadData();
      this.cargar_metricas_adicionales();
    }, 5 * 60 * 1000); // Cada 5 minutos
  }

  // ======================== MENSAJES ========================

  mostrar_error(mensaje: string): void {
    iziToast.error({
      title: 'Error',
      message: mensaje,
      position: 'topRight'
    });
  }

  actualizar_dashboard(): void {
    iziToast.info({
      title: 'Actualizando',
      message: 'Cargando datos más recientes...',
      position: 'topRight'
    });
    this.loadData();
    this.cargar_metricas_adicionales();
  }

  // ======================== GETTERS PARA EL TEMPLATE ========================

  get porcentaje_cambio_ventas_hoy(): number {
    if (!this.resumen_hoy.hoy || !this.resumen_hoy.ayer) return 0;
    return this.calcular_porcentaje_cambio(
      parseFloat(this.resumen_hoy.hoy.ingresos_hoy), 
      parseFloat(this.resumen_hoy.ayer.ingresos_ayer)
    );
  }

  get tiene_alertas_stock(): boolean {
    return this.productos_stock_bajo && this.productos_stock_bajo.length > 0;
  }

  get total_productos_registrados(): number {
    return this.metricas_generales.productos?.total_productos || 0;
  }

  get total_usuarios_registrados(): number {
    return this.metricas_generales.usuarios?.total_usuarios || 0;
  }
}
