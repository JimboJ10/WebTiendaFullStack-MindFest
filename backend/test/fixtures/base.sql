-- Esquema mínimo desechable de CI. Las migraciones reales se aplican después.
CREATE TABLE usuario(usuarioid serial PRIMARY KEY, email text, nombres text, apellidos text);
CREATE TABLE direccion(direccionid serial PRIMARY KEY, usuarioid int REFERENCES usuario);
CREATE TABLE producto(productoid serial PRIMARY KEY, titulo text, precio numeric, stock int, categoriaid int, nventas int);
CREATE TABLE carrito(carritoid serial PRIMARY KEY, usuarioid int REFERENCES usuario, productoid int REFERENCES producto, cantidad int, precio numeric);
CREATE TABLE estado_venta(estadoid int PRIMARY KEY, nombre text);
INSERT INTO estado_venta VALUES (1,'Procesando'),(5,'Cancelado');
CREATE TABLE venta(ventaid serial PRIMARY KEY, usuarioid int REFERENCES usuario, nventa text, subtotal numeric,
    enviotitulo text, direccionid int, transaccion text, cupon text, nota text, envioprecio numeric,
    fecha timestamp, estadoid int REFERENCES estado_venta, nota_estado text);
CREATE TABLE detalleventa(detalleventaid serial PRIMARY KEY, ventaid int REFERENCES venta, productoid int, cantidad int, subtotal numeric, usuarioid int);
CREATE TABLE promocion(promocionid serial PRIMARY KEY, codigo text, nombre text, descripcion text, tipo_descuento text,
    valor_descuento numeric, descuento_maximo numeric, monto_minimo_compra numeric DEFAULT 0, fecha_inicio timestamp,
    fecha_fin timestamp, limite_usos int, usos_actuales int, limite_por_usuario int DEFAULT 1, activo boolean, visible_publico boolean);
CREATE TABLE promocion_categoria(promocionid int, categoriaid int);
CREATE TABLE promocion_producto(promocionid int, productoid int);
CREATE TABLE promocion_usuario(promocionid int, usuarioid int);
CREATE TABLE promocion_uso(promocionid int, usuarioid int, ventaid int, monto_descuento numeric, fecha_uso timestamp);
CREATE TABLE configuracion_sistema(configuracionid serial PRIMARY KEY, clave text, valor text);
CREATE TABLE plan_cuentas(cuentaid serial PRIMARY KEY, codigo text);
INSERT INTO plan_cuentas(codigo) VALUES ('1102'),('5105'),('4101'),('4103');
CREATE TABLE asiento_contable(asientoid serial PRIMARY KEY, numero_asiento text, fecha_asiento date,
    descripcion text, tipo_asiento text, referencia_documento text, tipo_documento text, total_debe numeric, total_haber numeric, estado text);
CREATE TABLE detalle_asiento(asientoid int, cuentaid int, debe numeric, haber numeric, descripcion text, referencia text);
CREATE TABLE flujo_caja(fecha date, tipo text, categoria text, concepto text, monto numeric, metodo_pago text,
    referencia_documento text, usuarioid int, estado text);
-- Objetos que requieren las concesiones y los disparadores de security.sql.
CREATE TABLE rol_usuario(usuarioid int);
CREATE TABLE usuario_permiso(usuarioid int);
CREATE TABLE rol(rolid serial PRIMARY KEY);
CREATE TABLE permiso(permisoid int);
CREATE TABLE empleado(empleadoid int);
CREATE TABLE inventario(inventarioid int);
CREATE TABLE orden_compra(ordencompraid int);
CREATE TABLE auditoria_configuracion(id int);
CREATE TABLE cargo(id int);
CREATE TABLE categoria(id int);
CREATE TABLE departamento(id int);
CREATE TABLE detalle_orden_compra(id int);
CREATE TABLE estado_orden_compra(id int);
CREATE TABLE historial_cargo(id int);
CREATE TABLE log_actividad_empleado(id int);
CREATE TABLE notificacion_sistema(id int);
CREATE TABLE notificacion_usuario(id int);
CREATE TABLE politica_precio(id int);
CREATE TABLE proveedor(id int);
CREATE TABLE resena(id int);
