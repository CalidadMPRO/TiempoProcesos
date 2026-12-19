# Estudio de Tiempos Impactex

Aplicación web multiusuario para uso dentro de la red local (LAN) de Impactex. Está construida con Node.js, Express y PostgreSQL y conserva los cuatro apartados de la aplicación: **Estudio, Tiempos, Resultados y Mis estudios**.

> **Importante:** este repositorio contiene el código de la aplicación. GitHub no ejecuta el servidor ni aloja la base de datos. Para el uso multiusuario descrito, Node.js y PostgreSQL deben instalarse en un computador Windows 11 que permanezca encendido dentro de la red local.

## Funcionalidades

- Acceso mediante usuario y contraseña.
- Roles de usuario y administrador.
- Cada usuario administra únicamente sus propios estudios.
- El administrador puede consultar, modificar y eliminar los estudios de todos los usuarios.
- Almacenamiento centralizado de estudios en PostgreSQL.
- Interfaz web accesible desde otros computadores de la misma LAN.

## Requisitos

- Windows 11 en el computador servidor.
- Node.js 20 o superior.
- PostgreSQL instalado en el servidor.
- Navegadores modernos en los computadores clientes.

## Instalación rápida en Windows 11

1. Descargue o clone este repositorio en el computador servidor.
2. Instale Node.js y PostgreSQL.
3. Cree el usuario y la base de datos en PostgreSQL:

   ```sql
   CREATE USER impactex_app WITH PASSWORD 'CAMBIAR_PASSWORD_LARGA';
   CREATE DATABASE impactex_estudio OWNER impactex_app;
   ```

4. Copie `.env.example` con el nombre `.env` y edite sus valores. Cambie obligatoriamente `DATABASE_URL`, `JWT_SECRET` y `ADMIN_PASSWORD` por credenciales privadas y seguras.
5. Abra PowerShell en la carpeta del proyecto y ejecute:

   ```powershell
   npm install
   npm start
   ```

6. En el servidor abra `http://localhost:3000`.
7. Para entrar desde otro computador de la LAN, use `http://IP-LOCAL-DEL-SERVIDOR:3000`.

La primera ejecución prepara las tablas y crea la cuenta administradora configurada en `.env`.

## Configuración y seguridad

- **Nunca suba `.env` a GitHub.** El archivo está excluido mediante `.gitignore`; publique únicamente `.env.example` sin contraseñas reales.
- Mantenga el repositorio como **privado** si contiene código o procesos internos de Impactex.
- Limite el puerto TCP `3000` al perfil de red privada y a la LAN en el Firewall de Windows.
- No configure redirección de puertos del router ni exponga la aplicación directamente a internet.
- Use contraseñas únicas y largas para PostgreSQL y para la cuenta administradora.
- Realice respaldos periódicos de PostgreSQL y pruebe su restauración.

## Estructura del proyecto

```text
impactex-multiusuario/
├── public/
│   ├── app.html
│   ├── login.html
│   └── usuarios.html
├── .env.example
├── .gitignore
├── INSTRUCCIONES-WINDOWS11.txt
├── package.json
├── schema.sql
└── server.js
```

## Validación antes de uso oficial

Esta entrega debe instalarse y probarse en el entorno real de Windows 11 y PostgreSQL antes de utilizarse como sistema oficial. Verifique inicio de sesión, permisos, creación/edición/eliminación de estudios, acceso simultáneo desde varios equipos, exportaciones y recuperación desde respaldos.

Los estudios que estaban guardados en el `localStorage` del navegador de la versión independiente no se importan automáticamente a PostgreSQL. Conserve esa versión y exporte o respalde la información anterior antes de migrar.

Consulte [INSTRUCCIONES-WINDOWS11.txt](INSTRUCCIONES-WINDOWS11.txt) para el procedimiento ampliado.
