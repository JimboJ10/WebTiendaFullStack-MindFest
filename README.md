# WebTienda

Monorepo del proyecto de tienda en línea con tres partes principales:

- `admin/`: panel administrativo en Angular para gestionar productos, ventas, clientes, reportes y configuración.
- `backend/`: API en Node.js y Express con PostgreSQL, autenticación, 2FA, correo y Socket.IO.
- `tienda/`: frontend público en Angular para la experiencia de compra del cliente.

## Estructura

```text
WebTienda/
├─ admin/
├─ backend/
└─ tienda/
```

## Tecnologías

- Angular 17 y Angular 18
- Node.js y Express
- PostgreSQL
- Socket.IO
- JWT y dotenv
- Nodemailer y 2FA

## Requisitos

- Node.js 18 o superior
- npm
- PostgreSQL

## Configuración local

### 1. Backend

1. Entra a `backend/`.
2. Crea tu archivo `.env` a partir de `.env.example`.
3. Instala dependencias con `npm install`.
4. Arranca el servidor con `npm start`.

Variables esperadas en el backend:

```env
PORT=3000
DB_HOST=
DB_USER=
DB_PASSWORD=
DB_DATABASE=
DB_PORT=5432
JWT_SECRET=
EMAIL_USER=
EMAIL_PASS=
FRONTEND_URL=http://localhost:4400
ADMIN_FRONTEND_URL=http://localhost:4300
NODE_ENV=development
```

### 2. Admin

1. Entra a `admin/`.
2. Instala dependencias con `npm install`.
3. Ejecuta `npm start`.

Por defecto corre en `http://localhost:4300`.

### 3. Tienda

1. Entra a `tienda/`.
2. Instala dependencias con `npm install`.
3. Ejecuta `npm start`.

Por defecto corre en `http://localhost:4400`.

## Cómo subirlo a GitHub como un solo repositorio

1. Coloca esta carpeta `WebTienda` como la raíz del repositorio.
2. Verifica que el archivo `.env` del backend no se suba.
3. Crea el repo en GitHub.
4. Desde la raíz ejecuta:

```bash
git init
git add .
git commit -m "Initial monorepo setup"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/TU_REPOSITORIO.git
git push -u origin main
```

## Seguridad

- No subir archivos `.env` ni credenciales reales.
- No subir exports sensibles de base de datos o reportes personales.
- Mantener solo archivos necesarios para ejecutar y entender el proyecto.

## Notas para reclutadores

Este repositorio está organizado para mostrar de forma clara la lógica completa del sistema: backend, panel administrativo y tienda pública. La separación de carpetas facilita revisar el flujo entre autenticación, administración y experiencia de compra.