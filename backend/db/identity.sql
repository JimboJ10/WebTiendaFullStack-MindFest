BEGIN;
CREATE TABLE IF NOT EXISTS seguridad.factor (
    usuarioid integer PRIMARY KEY REFERENCES public.usuario(usuarioid) ON DELETE CASCADE,
    codigos text[] NOT NULL DEFAULT '{}',
    ultimo_paso bigint NOT NULL DEFAULT -1
);
GRANT SELECT, INSERT, UPDATE, DELETE ON seguridad.factor TO mindfest_app;
GRANT SELECT ON seguridad.factor TO mindfest_backup;
COMMIT;
