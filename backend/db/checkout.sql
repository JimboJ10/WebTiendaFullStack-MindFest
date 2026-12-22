-- Ejecutar tras security.sql. No se reescriben importes ni existencias históricos.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE venta ADD COLUMN IF NOT EXISTS subtotal_productos numeric(16,2),
    ADD COLUMN IF NOT EXISTS descuento_total numeric(16,2),
    ADD COLUMN IF NOT EXISTS comision_pasarela numeric(16,2);
CREATE UNIQUE INDEX IF NOT EXISTS venta_pago_unico ON venta(transaccion)
    WHERE transaccion IS NOT NULL AND transaccion <> '' AND transaccion <> 'PAYPAL';
CREATE UNIQUE INDEX IF NOT EXISTS carrito_usuario_producto ON carrito(usuarioid,productoid);
DO $$
DECLARE r record;
BEGIN
    FOR r IN SELECT * FROM (VALUES
        ('producto','stock >= 0 AND precio >= 0'),
        ('carrito','cantidad > 0 AND precio >= 0'),
        ('detalleventa','cantidad > 0 AND subtotal >= 0'),
        ('venta','subtotal >= 0 AND envioprecio >= 0 AND (subtotal_productos IS NULL OR
            (descuento_total BETWEEN 0 AND subtotal_productos AND comision_pasarela BETWEEN 0 AND subtotal
            AND subtotal = subtotal_productos - descuento_total + envioprecio))')
    ) AS reglas(tabla,expresion)
    LOOP
        IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid=r.tabla::regclass AND conname='checkout_importes') THEN
            EXECUTE format('ALTER TABLE %I ADD CONSTRAINT checkout_importes CHECK (%s)',r.tabla,r.expresion);
        END IF;
    END LOOP;
END $$;

CREATE TABLE IF NOT EXISTS pago_orden (
    orden varchar(64) PRIMARY KEY,
    usuarioid int NOT NULL REFERENCES usuario,
    referencia uuid UNIQUE NOT NULL,
    cotizacion jsonb NOT NULL,
    creado timestamptz NOT NULL DEFAULT now(),
    estado text NOT NULL DEFAULT 'creada' CHECK (estado IN ('creada','reservada','pagada','rechazada')),
    ventaid int UNIQUE REFERENCES venta,
    captura varchar(64) UNIQUE,
    revision boolean NOT NULL DEFAULT false,
    CHECK ((estado='pagada') = (ventaid IS NOT NULL AND captura IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS reserva_por_usuario ON pago_orden(usuarioid) WHERE estado='reservada';
CREATE TABLE IF NOT EXISTS reserva_producto (
    orden varchar(64) REFERENCES pago_orden,
    productoid int REFERENCES producto,
    cantidad int NOT NULL CHECK(cantidad > 0),
    direccionid int NOT NULL REFERENCES direccion,
    promocionid int REFERENCES promocion,
    PRIMARY KEY (orden, productoid)
);
CREATE TABLE IF NOT EXISTS movimiento_stock (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fecha timestamptz NOT NULL DEFAULT now(),
    productoid int NOT NULL, anterior int NOT NULL, nuevo int NOT NULL,
    referencia text
);
CREATE OR REPLACE FUNCTION seguridad.registrar_stock() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
    INSERT INTO public.movimiento_stock(productoid,anterior,nuevo,referencia)
    VALUES (NEW.productoid,OLD.stock,NEW.stock,current_setting('mindfest.operacion',true));
    RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION seguridad.registrar_stock() FROM PUBLIC;
CREATE OR REPLACE TRIGGER stock_historial AFTER UPDATE OF stock ON producto
    FOR EACH ROW WHEN (OLD.stock IS DISTINCT FROM NEW.stock) EXECUTE FUNCTION seguridad.registrar_stock();
CREATE TABLE IF NOT EXISTS pago_aviso (
    evento varchar(100) PRIMARY KEY, tipo varchar(100) NOT NULL,
    orden varchar(64), fecha timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON pago_orden TO mindfest_app;
GRANT SELECT, INSERT, DELETE ON reserva_producto TO mindfest_app;
GRANT SELECT, INSERT ON pago_aviso TO mindfest_app;
GRANT SELECT ON pago_orden,reserva_producto,movimiento_stock,pago_aviso TO mindfest_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO mindfest_backup;
COMMIT;
