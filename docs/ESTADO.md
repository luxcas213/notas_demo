# Estado del proyecto

Registro vivo de qué está hecho, qué falta y qué hay que verificar.
Actualizar en cada sesión de trabajo. Última actualización: **2026-08-05**.

Leyenda:
- ✅ **Hecho y verificado** — el código existe y una verificación automática lo comprueba.
- 🟡 **Escrito, sin verificar** — el código existe y compila, pero nunca se ejecutó de verdad.
- ❌ **No implementado** — todavía no existe.

**La aplicación está completa: 55 checks automáticos en verde** (`npm run verify` + `npm run verify:http`, con `VERIFY_AI=1`). Falta probarla en un navegador y provisionar la base de producción.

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

## 4. Frontend

Todo construido. **Ojo con el alcance de la verificación**: las páginas están comprobadas por el HTML que devuelve el servidor (`npm run verify:http` valida que el workspace renderice el documento, que la home liste los recientes, que el middleware redirija y que un documento ajeno dé 404), más `tsc`, ESLint y el build de producción. **Nadie hizo clic en la app en un navegador todavía** — la interactividad del cliente (TipTap, propuestas, resize) no está verificada visualmente.

| Item | Estado | Nota |
|---|---|---|
| `/login` y `/signup` | ✅ | Formulario único, verificado que renderiza y que el login funciona. |
| Middleware de rutas protegidas | ✅ | Verificado: sin sesión redirige a `/login` y recuerda el destino en `?next=`. |
| `/` (home) | ✅ | Documentos recientes con "hace X". Estado vacío que explica el flujo. |
| Sidebar con árbol de carpetas | 🟡 | Crear/renombrar/color/eliminar carpetas y documentos, anidado sin límite. Lógica verificada por la API; los clics no. |
| Workspace (chat + propuesta embebida) | 🟡 | La propuesta es un editor real dentro del chat, con Aceptar/Descartar. |
| Vista de Documento (lectura/edición) | 🟡 | TipTap + KaTeX, autoguardado con indicador. |
| Selección de contenido → contexto de IA | 🟡 | Seleccionar bloques cambia el chat a modo "reemplazar selección". |
| Export PDF (CSS de impresión) | 🟡 | `window.print()` sobre el modo lectura; oculta el chrome, evita cortar ecuaciones. |
| Tema claro/oscuro | 🟡 | Se aplica antes del primer pintado para que no haya flash. |

**Diseño**: paleta y layout de ChatGPT (sidebar recogido, columna centrada, bordes finos en vez de sombras, composer tipo píldora), con identidad propia de AI Notes. El documento va en serif a propósito: tiene que leerse como un impreso, no como más interfaz.

## 5. Lo que falta para decir "terminado"

1. **Probarlo en un navegador de verdad.** Es el hueco real de verificación (ver arriba).
2. **Producción**: sin base de datos ni variables de entorno en Vercel (bloqueantes abajo).

## 6. Bloqueantes

**#1 — Faltan todas las variables de entorno en Vercel.**
`vercel env ls` devuelve vacío. El deploy buildea (nada toca la base en build time) pero en producción falla todo lo que use auth o datos. Hay que cargar `AUTH_SECRET`, `DATABASE_URL`, `DIRECT_URL` y `GOOGLE_GENERATIVE_AI_API_KEY`.

**#2 — No hay base de datos en la nube.**
El desarrollo local ya no está bloqueado (Postgres local vía `prisma dev`), pero producción sí.

## 7. Cómo verificar

```bash
npx prisma dev start ainotes         # deja el Postgres local corriendo en segundo plano
npm run verify                       # 32 checks: lógica de dominio contra la base
VERIFY_AI=1 npm run verify           # + 3 checks con llamadas reales a Gemini
VERIFY_AI=1 npm run verify:http      # 20 checks: HTTP, login, páginas y el recorrido completo
```

`npm run verify:http` levanta y baja su propio servidor. Si la base local se
apagó (reinicio, cierre de sesión), `npx prisma dev ls` lo muestra y
`npx prisma dev start ainotes` la vuelve a levantar.

## 8. Decisiones tomadas que NO hay que volver a discutir

Documentadas con su razón en [ARCHITECTURE.md](./ARCHITECTURE.md): por qué Gemini y no Claude/GPT, por qué JWT y no sesiones de DB, por qué el PDF sale del navegador y no de LaTeX compilado, por qué carpetas anidadas, por qué la temperatura queda en el default.
