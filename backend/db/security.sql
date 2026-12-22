-- Ejecutar con el propietario de la base y permiso CREATEROLE tras cargar el esquema.
BEGIN;
SET LOCAL search_path = pg_catalog, public;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'mindfest_app') THEN
        CREATE ROLE mindfest_app NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'mindfest_reports') THEN
        CREATE ROLE mindfest_reports NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'mindfest_backup') THEN
        CREATE ROLE mindfest_backup NOLOGIN;
    END IF;
    IF EXISTS (SELECT FROM pg_roles WHERE rolname IN ('mindfest_app','mindfest_reports','mindfest_backup')
        AND (rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)) THEN
        RAISE EXCEPTION 'Revise los roles existentes de MindFest';
    END IF;
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO mindfest_app, mindfest_reports, mindfest_backup', current_database());
END $$;

CREATE SCHEMA IF NOT EXISTS seguridad;
REVOKE ALL ON SCHEMA seguridad FROM PUBLIC;
CREATE TABLE IF NOT EXISTS seguridad.eventos (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fecha timestamptz NOT NULL DEFAULT clock_timestamp(),
    metodo varchar(10) NOT NULL,
    ruta varchar(200) NOT NULL,
    usuario_id bigint,
    rol varchar(64),
    recurso_id bigint,
    estado smallint NOT NULL CHECK (estado BETWEEN 100 AND 599)
);
CREATE TABLE IF NOT EXISTS seguridad.cambios (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fecha timestamptz NOT NULL DEFAULT clock_timestamp(),
    conexion name NOT NULL DEFAULT session_user,
    tabla name NOT NULL,
    accion varchar(6) NOT NULL,
    recurso_id bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS eventos_fecha ON seguridad.eventos(fecha);
CREATE INDEX IF NOT EXISTS cambios_fecha ON seguridad.cambios(fecha);
REVOKE ALL ON seguridad.eventos, seguridad.cambios FROM PUBLIC, mindfest_app;
GRANT USAGE ON SCHEMA seguridad TO mindfest_app, mindfest_backup;
GRANT INSERT (metodo, ruta, usuario_id, rol, recurso_id, estado) ON seguridad.eventos TO mindfest_app;

-- Solo el disparador puede agregar cambios confirmados. Nunca copia los valores de negocio.
CREATE OR REPLACE FUNCTION seguridad.registrar_cambio() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    recurso bigint;
BEGIN
    IF TG_OP = 'DELETE' THEN
        recurso := (to_jsonb(OLD) ->> TG_ARGV[0])::bigint;
    ELSE
        recurso := (to_jsonb(NEW) ->> TG_ARGV[0])::bigint;
    END IF;
    INSERT INTO seguridad.cambios(tabla, accion, recurso_id) VALUES (TG_TABLE_NAME, TG_OP, recurso);
    RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION seguridad.registrar_cambio() FROM PUBLIC;

DO $$
DECLARE
    t record;
BEGIN
    FOR t IN SELECT * FROM (VALUES
        ('usuario','usuarioid'), ('rol_usuario','usuarioid'), ('usuario_permiso','usuarioid'),
        ('rol','rolid'), ('permiso','permisoid'), ('empleado','empleadoid'),
        ('producto','productoid'), ('inventario','inventarioid'), ('venta','ventaid'),
        ('orden_compra','ordencompraid'), ('promocion','promocionid'),
        ('configuracion_sistema','configuracionid'), ('asiento_contable','asientoid')
    ) AS tablas(nombre, clave)
    LOOP
        EXECUTE format('CREATE OR REPLACE TRIGGER mindfest_cambio AFTER INSERT OR UPDATE OR DELETE
            ON public.%I FOR EACH ROW EXECUTE FUNCTION seguridad.registrar_cambio(%L)', t.nombre, t.clave);
    END LOOP;
END $$;

GRANT USAGE ON SCHEMA public TO mindfest_app, mindfest_reports, mindfest_backup;
GRANT SELECT ON asiento_contable, auditoria_configuracion, cargo, carrito, categoria, configuracion_sistema,
    departamento, detalle_asiento, detalle_orden_compra, detalleventa, direccion, empleado, estado_orden_compra,
    estado_venta, flujo_caja, historial_cargo, inventario, log_actividad_empleado, notificacion_sistema,
    notificacion_usuario, orden_compra, permiso, plan_cuentas, politica_precio, producto, promocion,
    promocion_categoria, promocion_producto, promocion_uso, promocion_usuario, proveedor, resena, rol,
    rol_usuario, usuario, usuario_permiso, venta TO mindfest_app;
GRANT INSERT ON asiento_contable, auditoria_configuracion, carrito, categoria, detalle_asiento, detalle_orden_compra,
    detalleventa, direccion, empleado, flujo_caja, historial_cargo, inventario, log_actividad_empleado,
    notificacion_sistema, notificacion_usuario, orden_compra, permiso, plan_cuentas, politica_precio, producto,
    promocion, promocion_categoria, promocion_producto, promocion_uso, promocion_usuario, proveedor,
    resena, rol, rol_usuario, usuario, usuario_permiso, venta TO mindfest_app;
GRANT UPDATE ON asiento_contable, carrito, categoria, configuracion_sistema, detalle_orden_compra, direccion,
    empleado, historial_cargo, inventario, notificacion_sistema, orden_compra, permiso, plan_cuentas, politica_precio,
    producto, promocion, proveedor, rol, usuario, venta TO mindfest_app;
GRANT DELETE ON carrito, categoria, detalle_orden_compra, inventario, permiso, producto, promocion,
    promocion_categoria, promocion_producto, promocion_usuario, proveedor, resena, rol, rol_usuario,
    usuario_permiso TO mindfest_app;

DO $$
DECLARE
    sec regclass;
BEGIN
    FOR sec IN SELECT d.objid::regclass FROM pg_depend d JOIN pg_class s ON s.oid = d.objid
        WHERE d.classid = 'pg_class'::regclass AND d.refclassid = 'pg_class'::regclass
          AND s.relkind = 'S' AND s.relnamespace = 'public'::regnamespace AND d.deptype IN ('a','i')
          AND has_table_privilege('mindfest_app', d.refobjid, 'INSERT')
    LOOP
        EXECUTE format('GRANT USAGE ON SEQUENCE %s TO mindfest_app', sec);
    END LOOP;
END $$;

GRANT SELECT (ventaid, fecha, subtotal, envioprecio, estadoid) ON venta TO mindfest_reports;
GRANT SELECT (productoid, categoriaid, titulo, precio, stock, nventas) ON producto TO mindfest_reports;
GRANT SELECT ON ALL TABLES IN SCHEMA public, seguridad TO mindfest_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public, seguridad TO mindfest_backup;
COMMIT;
