import { Routes, RouterModule } from "@angular/router";
import { ModuleWithProviders } from "@angular/core";
import { LoginComponent } from "./components/login/login.component";
import { AuthGuard } from './guards/auth.guard';
import { LoginGuard } from './guards/login.guard';
import { IndexClienteComponent } from "./components/clientes/index-cliente/index-cliente.component";
import { CreateClienteComponent } from "./components/clientes/create-cliente/create-cliente.component";
import { EditClienteComponent } from "./components/clientes/edit-cliente/edit-cliente.component";
import { CreateProductoComponent } from "./components/productos/create-producto/create-producto.component";
import { IndexProductoComponent } from "./components/productos/index-producto/index-producto.component";
import { UpdateProductoComponent } from "./components/productos/update-producto/update-producto.component";
import { InventarioProductoComponent } from "./components/productos/inventario-producto/inventario-producto.component";
import { IndexVentasComponent } from "./components/ventas/index-ventas/index-ventas.component";
import { DetalleVentasComponent } from "./components/ventas/detalle-ventas/detalle-ventas.component";
import { ReviewsProductoComponent } from "./components/productos/reviews-producto/reviews-producto.component";
import { IndexProveedorComponent } from "./components/proveedores/index-proveedor/index-proveedor.component";
import { CreateProveedorComponent } from "./components/proveedores/create-proveedor/create-proveedor.component";
import { EditProveedorComponent } from "./components/proveedores/edit-proveedor/edit-proveedor.component";
import { ShowProveedorComponent } from "./components/proveedores/show-proveedor/show-proveedor.component";
import { ProductosProveedorComponent } from "./components/proveedores/productos-proveedor/productos-proveedor.component";
import { IndexOrdenCompraComponent } from "./components/ordenes-compra/index-orden-compra/index-orden-compra.component";
import { CreateOrdenCompraComponent } from "./components/ordenes-compra/create-orden-compra/create-orden-compra.component";
import { EditOrdenCompraComponent } from "./components/ordenes-compra/edit-orden-compra/edit-orden-compra.component";
import { ShowOrdenCompraComponent } from "./components/ordenes-compra/show-orden-compra/show-orden-compra.component";
import { RecibirProductosComponent } from "./components/ordenes-compra/recibir-productos/recibir-productos.component";
import { IndexFinanzasComponent } from "./components/finanzas/index-finanzas/index-finanzas.component";
import { PlanCuentasComponent } from "./components/finanzas/plan-cuentas/plan-cuentas.component";
import { CrearCuentaComponent } from "./components/finanzas/crear-cuenta/crear-cuenta.component";
import { AsientosContablesComponent } from "./components/finanzas/asientos-contables/asientos-contables.component";
import { CrearAsientoComponent } from "./components/finanzas/crear-asiento/crear-asiento.component";
import { FlujoCajaComponent } from "./components/finanzas/flujo-caja/flujo-caja.component";
import { RegistrarMovimientoComponent } from "./components/finanzas/registrar-movimiento/registrar-movimiento.component";
import { BalanceGeneralComponent } from "./components/finanzas/balance-general/balance-general.component";
import { EstadoResultadosComponent } from "./components/finanzas/estado-resultados/estado-resultados.component";
import { EditarCuentaComponent } from "./components/finanzas/editar-cuenta/editar-cuenta.component";
import { IndexReportesComponent } from "./components/reportes/index-reportes/index-reportes.component";
import { ReporteVentasPeriodoComponent } from "./components/reportes/reporte-ventas-periodo/reporte-ventas-periodo.component";
import { ReporteVentasProductoComponent } from "./components/reportes/reporte-ventas-producto/reporte-ventas-producto.component";
import { ReporteVentasClienteComponent } from "./components/reportes/reporte-ventas-cliente/reporte-ventas-cliente.component";
import { ReporteStockActualComponent } from "./components/reportes/reporte-stock-actual/reporte-stock-actual.component";
import { ReporteMovimientosInventarioComponent } from "./components/reportes/reporte-movimientos-inventario/reporte-movimientos-inventario.component";
import { ReporteCuentasPagarComponent } from "./components/reportes/reporte-cuentas-pagar/reporte-cuentas-pagar.component";
import { ReporteActividadUsuariosComponent } from "./components/reportes/reporte-actividad-usuarios/reporte-actividad-usuarios.component";
import { ReporteEstadoPagosComponent } from "./components/reportes/reporte-estado-pagos/reporte-estado-pagos.component";
import { VerAsientoComponent } from "./components/finanzas/ver-asiento/ver-asiento.component";
import { IndexEmpleadosComponent } from "./components/empleados/index-empleados/index-empleados.component";
import { CreateEmpleadosComponent } from "./components/empleados/create-empleados/create-empleados.component";
import { RolesEmpleadosComponent } from "./components/empleados/roles-empleados/roles-empleados.component";
import { EditEmpleadosComponent } from "./components/empleados/edit-empleados/edit-empleados.component";
import { ShowEmpleadosComponent } from "./components/empleados/show-empleados/show-empleados.component";
import { IndexPromocionesComponent } from "./components/promociones/index-promociones/index-promociones.component";
import { CreatePromocionComponent } from "./components/promociones/create-promocion/create-promocion.component";
import { EditPromocionComponent } from "./components/promociones/edit-promocion/edit-promocion.component";
import { ShowPromocionComponent } from "./components/promociones/show-promocion/show-promocion.component";
import { IndexConfiguracionComponent } from "./components/configuracion/index-configuracion/index-configuracion.component";
import { DashboardComponent } from "./components/dashboard/dashboard.component";
import { SecurityPanelComponent } from "./components/security-panel/security-panel.component";
import { ConfiguracionDobleFacComponent } from "./components/auth/configuracion-doble-fac/configuracion-doble-fac.component";
import { VerificacionDobleFacComponent } from "./components/auth/verificacion-doble-fac/verificacion-doble-fac.component";
import { SolicitarCambioPasswordComponent } from "./components/auth/solicitar-cambio-password/solicitar-cambio-password.component";
import { RestablecerPasswordComponent } from "./components/auth/restablecer-password/restablecer-password.component";
import { CambiarPasswordComponent } from "./components/auth/cambiar-password/cambiar-password.component";
import { RoleGuard } from "./guards/role.guard";

const appRoutes : Routes = [
    {path:'', redirectTo: 'dashboard', pathMatch:'full'},
    {path: 'dashboard', component:DashboardComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] }},
    {path: 'seguridad', component:SecurityPanelComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] }},
    {path: 'verificacion-2fa', component:VerificacionDobleFacComponent,},

    {path: 'solicitar-cambio-password', component: SolicitarCambioPasswordComponent, canActivate: [LoginGuard]},
    {path: 'restablecer-password', component: RestablecerPasswordComponent, canActivate: [LoginGuard]},
    {path: 'cambiar-password', component: CambiarPasswordComponent, canActivate: [AuthGuard]},

    {path: 'panel', children:[
        // ===== MÓDULOS SOLO PARA ADMIN =====
        {path: 'clientes', component:IndexClienteComponent, canActivate:[AuthGuard, RoleGuard], data: { roles: ['Admin'] }},
        {path: 'clientes/registro', component:CreateClienteComponent, canActivate:[AuthGuard, RoleGuard], data: { roles: ['Admin'] }},
        {path: 'clientes/:id', component:EditClienteComponent, canActivate:[AuthGuard, RoleGuard], data: { roles: ['Admin'] }},

        {path: 'productos/registro', component:CreateProductoComponent, canActivate:[AuthGuard, RoleGuard], data: { roles: ['Admin'] }},
        {path: 'productos', component:IndexProductoComponent, canActivate:[AuthGuard, RoleGuard], data: { roles: ['Admin'] }},
        {path: 'productos/:id', component:UpdateProductoComponent, canActivate:[AuthGuard, RoleGuard], data: { roles: ['Admin'] }},
        {path: 'productos/inventario/:id', component:InventarioProductoComponent, canActivate:[AuthGuard, RoleGuard], data: { roles: ['Admin'] }},
        {path: 'productos/reviews/:id', component:ReviewsProductoComponent, canActivate:[AuthGuard, RoleGuard], data: { roles: ['Admin'] }},
        
        { path: 'promociones', component: IndexPromocionesComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'promociones/registro', component: CreatePromocionComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'promociones/editar/:id', component: EditPromocionComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'promociones/:id', component: ShowPromocionComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },

        // ===== MÓDULOS PARA ADMIN Y ENCARGADO DE COMPRAS =====
        { path: 'proveedores', component: IndexProveedorComponent, canActivate: [AuthGuard], data: { roles: ['Admin', 'Encargado de Compras'] } },
        { path: 'proveedores/registro', component: CreateProveedorComponent, canActivate: [AuthGuard], data: { roles: ['Admin', 'Encargado de Compras'] } },
        { path: 'proveedores/editar/:id', component: EditProveedorComponent, canActivate: [AuthGuard], data: { roles: ['Admin', 'Encargado de Compras'] } },
        { path: 'proveedores/:id', component: ShowProveedorComponent, canActivate: [AuthGuard], data: { roles: ['Admin', 'Encargado de Compras'] } },
        { path: 'proveedores/productos/:id', component: ProductosProveedorComponent, canActivate: [AuthGuard], data: { roles: ['Admin', 'Encargado de Compras'] } },

        { path: 'ordenes-compra', component: IndexOrdenCompraComponent, canActivate: [AuthGuard], data: { roles: ['Admin', 'Encargado de Compras'] } },
        { path: 'ordenes-compra/registro', component: CreateOrdenCompraComponent, canActivate: [AuthGuard], data: { roles: ['Admin', 'Encargado de Compras'] } },
        { path: 'ordenes-compra/editar/:id', component: EditOrdenCompraComponent, canActivate: [AuthGuard], data: { roles: ['Admin', 'Encargado de Compras'] } },
        { path: 'ordenes-compra/:id', component: ShowOrdenCompraComponent, canActivate: [AuthGuard], data: { roles: ['Admin', 'Encargado de Compras'] } },
        { path: 'ordenes-compra/recibir/:id', component: RecibirProductosComponent, canActivate: [AuthGuard], data: { roles: ['Admin', 'Encargado de Compras'] } },

        // ===== RESTO DE MÓDULOS SOLO PARA ADMIN =====
        { path: 'finanzas', component: IndexFinanzasComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'finanzas/plan-cuentas', component: PlanCuentasComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'finanzas/plan-cuentas/crear', component: CrearCuentaComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'finanzas/plan-cuentas/editar/:id', component: EditarCuentaComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'finanzas/asientos', component: AsientosContablesComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'finanzas/asientos/crear', component: CrearAsientoComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'finanzas/asientos/ver/:id', component: VerAsientoComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } }, 
        { path: 'finanzas/flujo-caja', component: FlujoCajaComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'finanzas/flujo-caja/registrar', component: RegistrarMovimientoComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'finanzas/balance-general', component: BalanceGeneralComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'finanzas/estado-resultados', component: EstadoResultadosComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },

        { path: 'reportes', component: IndexReportesComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'reportes/ventas-periodo', component: ReporteVentasPeriodoComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'reportes/ventas-producto', component: ReporteVentasProductoComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'reportes/ventas-cliente', component: ReporteVentasClienteComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'reportes/stock-actual', component: ReporteStockActualComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'reportes/movimientos-inventario', component: ReporteMovimientosInventarioComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'reportes/estado-pagos', component: ReporteEstadoPagosComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'reportes/cuentas-pagar', component: ReporteCuentasPagarComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'reportes/actividad-usuarios', component: ReporteActividadUsuariosComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        
        { path: 'empleados', component: IndexEmpleadosComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'empleados/registro', component: CreateEmpleadosComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'empleados/roles', component: RolesEmpleadosComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'empleados/edit/:id', component: EditEmpleadosComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'empleados/:id', component: ShowEmpleadosComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },

        { path: 'configuracion', component: IndexConfiguracionComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin'] } },
        { path: 'configuracion-2fa', component: ConfiguracionDobleFacComponent, canActivate: [AuthGuard, RoleGuard], data: { roles: ['Admin', 'Encargado de Compras'] } },
        
        {path: 'ventas', component:IndexVentasComponent, canActivate:[AuthGuard, RoleGuard], data: { roles: ['Admin'] }},
        {path: 'ventas/:ventaid', component:DetalleVentasComponent, canActivate:[AuthGuard, RoleGuard], data: { roles: ['Admin'] }},
    ]},
    { path: 'login', component: LoginComponent, canActivate: [LoginGuard] },
];

export const appRoutingProviders : any[]=[];
export const routing : ModuleWithProviders<any> = RouterModule.forRoot(appRoutes);
