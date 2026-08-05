# AI Notes

El cuaderno inteligente para Ingeniería. Ver [info.md](./info.md) para la visión completa del producto y [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) para las decisiones técnicas y el modelo de datos.

## Stack

- **Next.js** (App Router) + TypeScript + Tailwind + shadcn/ui
- **Prisma** + PostgreSQL (Neon vía Vercel Storage)
- **Auth.js** (email/password, sesiones JWT)
- **Vercel AI SDK** + Google Gemini 3 Flash (free tier)
- Hosting: **Vercel** (Postgres, Blob)

## Setup local

1. Instalar dependencias:

   ```bash
   npm install
   ```

2. Variables de entorno — copiar `.env.example` a `.env.local` y completar:
   - `DATABASE_URL`: connection string de Postgres (Neon).
   - `AUTH_SECRET`: string random (`openssl rand -base64 32`).
   - `GOOGLE_GENERATIVE_AI_API_KEY`: key de [Google AI Studio](https://aistudio.google.com/apikey) (gratis).

3. Generar el cliente de Prisma y aplicar el schema:

   ```bash
   npx prisma generate
   npx prisma migrate dev
   ```

4. Levantar el servidor de desarrollo:

   ```bash
   npm run dev
   ```

## Comandos útiles

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de producción (usalo para verificar antes de un deploy) |
| `npx prisma studio` | Explorador visual de la base de datos |
| `npx prisma migrate dev` | Crea y aplica una migración a partir de cambios en `prisma/schema.prisma` |
