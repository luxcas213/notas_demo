# AI Notes

El cuaderno inteligente para Ingeniería. Ver [info.md](./info.md) para la visión completa del producto y [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) para las decisiones técnicas y el modelo de datos.

## Stack

- **Next.js** (App Router) + TypeScript + Tailwind + shadcn/ui
- **Prisma** + PostgreSQL (Neon vía Vercel Storage)
- **Auth.js** (email/password, sesiones JWT)
- **Vercel AI SDK** + Google Gemini 3 Flash (free tier)
- Hosting: **Vercel** (Postgres, Blob)

## Setup local

No hace falta base de datos en la nube para desarrollar.

1. Instalar dependencias:

   ```bash
   npm install
   ```

2. Copiar `.env.example` a `.env.local` y completar `AUTH_SECRET` (`openssl rand -base64 32`) y `GOOGLE_GENERATIVE_AI_API_KEY` (gratis en [Google AI Studio](https://aistudio.google.com/apikey)).

3. Levantar un Postgres local y dejarlo corriendo en su propia terminal:

   ```bash
   npx prisma dev --name ainotes
   ```

   Poner las URLs que imprime en `DATABASE_URL` y `DIRECT_URL`.

4. Aplicar el schema:

   ```bash
   npx prisma migrate dev
   ```

5. Arrancar:

   ```bash
   npm run dev
   ```

## Comandos útiles

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de producción (usalo antes de un deploy) |
| `npm run verify` | 35 checks del backend contra la base real |
| `VERIFY_AI=1 npm run verify` | Lo anterior + llamadas reales a Gemini |
| `npm run verify:http` | 14 checks de HTTP, login y sesiones (levanta su propio servidor) |
| `npx prisma studio` | Explorador visual de la base de datos |
| `npx prisma migrate dev` | Crea y aplica una migración desde `prisma/schema.prisma` |

## Estado

Ver [docs/ESTADO.md](./docs/ESTADO.md) — qué está hecho, qué falta, qué hay que verificar.
El backend está completo y verificado; el frontend todavía no existe.
