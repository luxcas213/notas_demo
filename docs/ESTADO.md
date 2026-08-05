# Estado del proyecto

Registro vivo de qué está hecho, qué falta y qué hay que verificar.
Actualizar en cada sesión de trabajo. Última actualización: **2026-08-05**.

Leyenda:
- ✅ **Hecho y verificado** — el código existe y una verificación automática lo comprueba.
- 🟡 **Escrito, sin verificar** — el código existe y compila, pero nunca se ejecutó de verdad.
- ❌ **No implementado** — todavía no existe.

**El backend está completo y verificado: 49 checks automáticos en verde** (`npm run verify` + `npm run verify:http`). Lo que falta es todo frontend.

---

## 1. Infraestructura

| Item | Estado | Nota |
|---|---|---|
| Scaffold Next.js 16 + TS + Tailwind 4 | ✅ | |
| shadcn/ui inicializado | ✅ | Instalados: `button`, `resizable`. |
| Repo en GitHub | ✅ | `luxcas213/notas_demo`. |
| Deploy en Vercel | 🟡 | Buildea, pero **sin variables de entorno** (ver bloqueante #1). |
| Base de datos local para desarrollo | ✅ | `npx prisma dev --name ainotes` levanta un Postgres local, gratis y sin cuenta. |
| Migraciones | ✅ | `init` + `preview_operations`, aplicadas. |
| Postgres (Neon) en Vercel | ❌ | **Lo tenés que crear vos** desde el dashboard → Storage. |
| Vercel Blob | ❌ | Nada del código lo usa todavía (es para fotos del pizarrón, funcionalidad futura). |

## 2. Backend

Todo verificado por `npm run verify` (dominio, contra Postgres real) y `npm run verify:http` (HTTP + auth, contra un servidor de verdad).

| Item | Estado | Nota |
|---|---|---|
| Schema Prisma (7 modelos, 4 enums) | ✅ | |
| Cliente Prisma + adapter `pg` | ✅ | |
| Auth.js: signup, login, sesión, rechazo de contraseña incorrecta | ✅ | Verificado sobre HTTP real con cookies. |
| Carpetas: crear, listar árbol, renombrar, color, mover, borrar | ✅ | Incluye protección contra mover una carpeta dentro de sí misma. |
| Documentos: crear, leer, renombrar, mover, borrar, guardar contenido | ✅ | LaTeX con backslashes sobrevive el ida y vuelta a JSON de Postgres. |
| Chat: historial, enviar instrucción, propuesta | ✅ | |
| Ciclo del Preview: pendiente → editar → aceptar/descartar | ✅ | Verificado que una propuesta pendiente **no** toca el documento. |
| Edición por selección (reemplazo de bloques) | ✅ | Verificado con IA real: corrigió el fragmento y dejó intacto lo de alrededor. |
| Aislamiento entre usuarios | ✅ | Ids ajenos devuelven 404, nunca 500 ni datos. |
| Borrado en cascada | ✅ | Carpeta → subcarpetas + documentos; documento → mensajes. |
| Export LaTeX | ✅ | `GET /api/documents/[id]/export` baja un `.tex` compilable. |
| Export PDF | 🟡 | Decisión: **no lleva endpoint**. Se usa el print-to-PDF del navegador sobre el modo lectura. Falta el CSS de impresión (frontend). |

### Rutas HTTP

```
POST   /api/signup
GET    /api/folders                         POST   /api/folders
PATCH  /api/folders/[id]                    DELETE /api/folders/[id]
POST   /api/documents
GET    /api/documents/[id]                  PATCH  /api/documents/[id]     DELETE /api/documents/[id]
GET    /api/documents/[id]/messages         POST   /api/documents/[id]/messages
GET    /api/documents/[id]/export
PATCH  /api/proposals/[id]                  POST   /api/proposals/[id]   { action: accept | discard }
```

## 3. IA

| Item | Estado | Nota |
|---|---|---|
| Conexión a Gemini | ✅ | La API key funciona. Modelo: `gemini-3.5-flash` (configurable con `AI_MODEL`). |
| Structured output con schema | ✅ | Schema de zod aplicado por el proveedor, no parseo de JSON a mano. |
| "Nunca inventa, pregunta" | ✅ | Verificado: ante "agregá el teorema" responde preguntando cuál. |
| Propuesta con LaTeX | ✅ | Verificado: genera el teorema de Rolle con `\to`, `\mathbb{R}`, etc. |
| Edición de una selección | ✅ | Verificado end-to-end. |

Ver [ARCHITECTURE.md](./ARCHITECTURE.md) sección "Diseño del motor de IA" para las decisiones (temperatura, formato de bloques, prompt).

## 4. Frontend — nada hecho todavía

| Item | Estado | Nota |
|---|---|---|
| `/` (home) | ❌ | Sigue el template de create-next-app. |
| `/login` y `/signup` | ❌ | **`src/auth.ts` ya apunta a `/login`** → hoy un redirect da 404. El backend ya funciona. |
| Middleware de rutas protegidas | ❌ | Hoy las páginas son públicas (las rutas de API sí están protegidas). |
| Pantalla de Documentos (árbol de carpetas) | ❌ | Sidebar tipo Notion, paleta fija de colores. |
| Workspace (chat + preview embebido) | ❌ | |
| Vista de Documento (lectura/edición) | ❌ | |
| Selección de contenido → contexto de IA | ❌ | El backend ya lo soporta; falta la UI que mande el rango de bloques. |
| CSS de impresión para el PDF | ❌ | |

**Diseño**: toda la UI sigue el lenguaje visual de ChatGPT (sidebar, columna centrada, paleta neutra, composer tipo píldora), con identidad propia de AI Notes. Hay un mock interactivo de la vista principal hecho y aprobado.

## 5. Dependencias que faltan instalar

- **TipTap** (`@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-mathematics`) — el editor.
- **KaTeX** — render de matemática.

(Playwright/Puppeteer ya **no** hacen falta: el PDF sale del print del navegador.)

## 6. Bloqueantes

**#1 — Faltan todas las variables de entorno en Vercel.**
`vercel env ls` devuelve vacío. El deploy buildea (nada toca la base en build time) pero en producción falla todo lo que use auth o datos. Hay que cargar `AUTH_SECRET`, `DATABASE_URL`, `DIRECT_URL` y `GOOGLE_GENERATIVE_AI_API_KEY`.

**#2 — No hay base de datos en la nube.**
El desarrollo local ya no está bloqueado (Postgres local vía `prisma dev`), pero producción sí.

## 7. Cómo verificar

```bash
npx prisma dev --name ainotes   # una vez, deja el Postgres local corriendo
npm run verify                  # 35 checks: lógica de dominio contra la base
VERIFY_AI=1 npm run verify      # + 3 checks con llamadas reales a Gemini
npm run verify:http             # 14 checks: HTTP, login y sesiones
```

`npm run verify:http` levanta y baja su propio servidor.

## 8. Decisiones tomadas que NO hay que volver a discutir

Documentadas con su razón en [ARCHITECTURE.md](./ARCHITECTURE.md): por qué Gemini y no Claude/GPT, por qué JWT y no sesiones de DB, por qué el PDF sale del navegador y no de LaTeX compilado, por qué carpetas anidadas, por qué la temperatura queda en el default.
