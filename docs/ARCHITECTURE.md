# Arquitectura

Decisiones técnicas para el MVP de AI Notes y por qué se tomaron. Ver [info.md](../info.md) para la visión de producto.

## Stack y por qué

| Pieza | Elección | Por qué |
|---|---|---|
| Hosting | Vercel | Ya decidido por el usuario. |
| Framework | Next.js (App Router, TS) | Un solo repo full-stack, se integra directo con Vercel. |
| DB | Postgres vía Vercel Storage (Neon) | Ya decidido. Conexión pooled para runtime, directa para migraciones (ver abajo). |
| ORM | Prisma 7 (driver adapters) | `@prisma/adapter-pg` + `pg`, config-first (`prisma.config.ts`), sin `url` en `schema.prisma`. |
| Auth | Auth.js v5, Credentials (email+password), sesiones **JWT** | Auth.js no soporta sesiones de base de datos con el provider de Credentials — sesión JWT es la única opción compatible, y de paso es la más simple (sin query por request). |
| UI | Tailwind + shadcn/ui | Componentes que se copian al repo (no una caja negra), calza con la idea de partir de diseños ya probados en vez de inventar desde cero. |
| Editor | TipTap (ProseMirror) + KaTeX | Rich text con matemática embebida. Bloques tipo "Teorema/Ejemplo" son texto libre con formato manual (no nodos tipados) — decisión explícita para el MVP. |
| IA | Vercel AI SDK + Google Gemini 3 Flash (free tier) | Cero costo: 1.500 req/día, 10 RPM en el tier gratis, suficiente para uso personal. La capa del AI SDK permite cambiar de proveedor (Claude, Groq, etc.) sin reescribir lógica. |
| Export PDF | Render HTML/KaTeX headless → PDF | Misma fidelidad visual que la app, sin motor LaTeX real (ver Preguntas resueltas). |
| Export LaTeX | Serializador propio del JSON de TipTap a `.tex` | Los nodos de matemática ya guardan el LaTeX crudo. |

## Modelo de datos (`prisma/schema.prisma`)

```
User ──< Account, Session (Auth.js)
User ──< Folder (dueño)
User ──< Document (dueño, denormalizado para no recorrer la jerarquía de carpetas en cada chequeo de permisos)

Folder (name, color, parentId → Folder)   ← árbol auto-referenciado, sin límite de profundidad
  └─< Folder (subcarpetas)
  └─< Document

Document (name, content: Json)            ← SIEMPRE contenido confirmado, nunca borradores
  └─< ChatMessage (role, content, previewContent?, previewStatus?)
```

Puntos clave:
- **`Folder` es un árbol genérico** (carpetas dentro de carpetas), no un modelo fijo de "Materias". Cada carpeta tiene nombre y un color de una paleta fija (enum `FolderColor`, 8 colores tipo Notion/Trello).
- **El Preview vive en `ChatMessage`**, no en `Document`. Un mensaje de la IA puede traer `previewContent` (el borrador propuesto) y `previewStatus` (pending/accepted/discarded). Aceptar un preview es la única forma de que `Document.content` cambie — así el documento nunca contiene borradores, tal como pide la filosofía del producto.
- **`Document.ownerId`** está denormalizado (además de `folderId`) para no tener que subir el árbol de carpetas en cada chequeo de "¿este documento es mío?".

## Conexión a la base de datos (Neon + Prisma 7)

Neon expone dos connection strings:
- **Pooled** (`-pooler` en el host): la usa la app en runtime, vía el adapter (`src/lib/prisma.ts`). Necesaria en serverless porque cada invocación puede abrir una conexión nueva y agotar el límite de la base sin pooling.
- **Direct** (sin pooler): la usa el CLI de Prisma (`migrate`, `studio`) — en Prisma 7 esto se configura en `prisma.config.ts` (`datasource.url`), no en `schema.prisma`.

Variables de entorno (`.env.local`, nunca se commitea):
- `DATABASE_URL` → pooled, la lee la app.
- `DIRECT_URL` → direct, la lee `prisma.config.ts` para el CLI.

## Diseño del motor de IA

Todo vive en `src/lib/ai.ts`. Cuatro decisiones que vale la pena entender antes de tocarlo:

### 1. Formato de bloques plano, no ProseMirror JSON

Al modelo se le pide una lista **plana** de bloques (`heading` / `paragraph` / `math`), no el JSON anidado de TipTap. Pedirle ProseMirror directamente invita a estructuras mal anidadas y difíciles de validar. La conversión a documento TipTap es una pasada lineal (`blocksToDoc`), y como es una función pura se puede verificar sin gastar una llamada a la IA.

La matemática inline viaja dentro del texto entre signos `$`, y se parsea a nodos `inlineMath` del lado nuestro.

### 2. La temperatura queda en el default — a propósito

El consejo genérico para salida estructurada es fijar la temperatura cerca de 0. **Acá no aplica.** Google recomienda explícitamente no tocarla en modelos Gemini 3.x: bajarla puede causar loops y degradar el razonamiento, y degrada peor justamente en contenido matemático, que es el corazón de este producto. Como el schema ya garantiza la forma de la respuesta, una temperatura baja no compraría nada.

La perilla queda expuesta igual: `AI_TEMPERATURE` la sobrescribe si algún día hay evidencia medida para cambiarla.

### 3. Preguntar es un resultado de primera clase

`AiReply` es una unión: o `question` o `proposal`. "La IA nunca inventa" no se puede lograr sólo con un prompt — el modelo necesita una forma legítima de volver sin contenido. Si el modelo devuelve una `proposal` vacía, se la trata como pregunta.

### 4. Schema enforcement en vez de parsear JSON

Se usa `Output.object` del AI SDK con un schema de zod, que el proveedor aplica del lado del modelo (~99.7% de compliance en Gemini). Cada campo lleva `.describe()` y el orden de las propiedades del schema coincide con el orden en que se describen en el prompt, porque un desajuste entre ambos degrada la salida.

### El flujo de edición

Una propuesta lleva una **operación**, no sólo contenido:

- **APPEND** — el estudiante pidió algo nuevo; se agrega al final.
- **REPLACE** — el estudiante seleccionó bloques `[from, to)`; la propuesta los reemplaza.

En el modo REPLACE al modelo se le pide la versión nueva **completa** del fragmento, y se le aclara que va a reemplazarlo entero. El texto del fragmento se lee del documento guardado, nunca de lo que manda el cliente: los dos pueden discrepar y gana el documento.

Los rangos se recortan (no se rechazan) al aplicarse, porque el documento pudo cambiar entre que el estudiante seleccionó y que aceptó.

## Preguntas ya resueltas (para no volver a discutirlas)

- **¿Por qué no LaTeX compilado real para el PDF?** Simplicidad para el MVP: renderizar el mismo HTML+KaTeX que ya se ve en pantalla es mucho menos trabajo que mantener un motor LaTeX (Tectonic) en el servidor, y da fidelidad visual equivalente. Se puede migrar más adelante si hace falta 100% fidelidad de publicación.
- **¿Por qué Gemini 3 Flash y no Claude/GPT?** Requisito explícito de costo cero. Gemini 3 Flash es la opción gratis con mejor consistencia de instrucciones entre las disponibles sin tarjeta.
- **¿Por qué JWT y no sesiones de base de datos?** No es una preferencia, es una limitación de Auth.js: el provider de Credentials no soporta el adapter de sesiones en base de datos.
- **¿Por qué carpetas anidadas y no "Materias" fijas?** El usuario pidió una jerarquía tipo sistema de archivos (carpetas dentro de carpetas, con nombre y color), más general que el ejemplo plano de `info.md`.
- **¿Por qué el export a PDF no tiene endpoint?** Porque el modo lectura ya renderiza el documento tal como debe imprimirse. El print-to-PDF del navegador da el mismo resultado sin meter un navegador headless (Playwright/Puppeteer) en una función serverless, que es pesado y frágil por los límites de tamaño. Sólo hace falta CSS de impresión.
- **¿Por qué la temperatura del modelo queda en el default?** Ver "Diseño del motor de IA" arriba — bajarla degrada el razonamiento matemático en Gemini 3.x.

## Frontend

### Auth.js partido en dos archivos

`auth.config.ts` es la mitad **edge-safe** (páginas, estrategia de sesión, callbacks) y es la única que importa el middleware. `auth.ts` le suma el adapter de Prisma y el provider de Credentials, y sólo corre en Node.

No es cosmético: el middleware corre en el Edge Runtime, que no tiene los módulos de Node. Importar `@/auth` desde ahí mete Prisma en el bundle del edge y el build tira warnings de `node:path` / `node:url`. Nunca importes `@/auth` desde el middleware.

### Un solo editor

`DocEditor` se usa tanto para el documento como para las propuestas dentro del chat. Es a propósito: la propuesta se renderiza con exactamente el mismo código que la va a renderizar una vez aceptada, así que lo que aprobás es lo que queda.

Los nodos de matemática de `@tiptap/extension-mathematics` (`inlineMath` / `blockMath`, con el LaTeX en `attrs.latex`) coinciden exactamente con lo que produce el backend, así que no hay capa de traducción.

### Guardado y condiciones de carrera

El documento se autoguarda con debounce, pero `flush()` importa tanto como el debounce: **aceptar una propuesta hace que el servidor vuelva a leer el documento y la propuesta para fusionarlos.** Si hay una edición local todavía en la ventana del debounce, el servidor fusiona sobre una copia vieja y esas teclas se pierden sin aviso. Por eso `resolve("accept")` primero hace `flush` del documento y empuja la propuesta local, y recién después acepta.

Por lo mismo, `DocEditor` compara el contenido entrante contra *lo último que él mismo emitió* (una comparación de referencia) en vez de serializar el documento entero en cada tecla.

### shadcn/ui corre sobre Base UI, no Radix — `onSelect` no existe

`components.json`/`shadcn` en este proyecto generó los componentes usando `@base-ui/react`, no Radix. Son APIs parecidas pero **no intercambiables**: en Radix, `DropdownMenuItem` expone `onSelect` (se dispara al elegir el ítem). En Base UI, `MenuItem` **no tiene `onSelect`** — el que existe es `onClick`.

El problema es silencioso: `onSelect` sigue siendo un prop válido de TypeScript en un `<div>` (es el evento nativo del DOM "se seleccionó texto"), así que **no tira error de tipos**, simplemente nunca se dispara con un click. Así se rompieron en silencio "Nuevo documento", "Renombrar", "Eliminar" y las demás acciones del menú — compilaba, pasaba lint, pasaba el build, y no hacía nada al clickear.

Regla para cualquier `DropdownMenuItem` nuevo: **usar `onClick`, nunca `onSelect`.**

### Impresión = export a PDF

El CSS de impresión oculta todo lo marcado con `data-print="hide"` y despliega `data-print="page"`. Además evita que un título quede huérfano al pie y que una ecuación se parta entre páginas.

## Verificación

El backend tiene dos suites, sin frameworks de testing: `node:assert` y nada más.

| Comando | Qué cubre |
|---|---|
| `npm run verify` | Lógica de dominio contra un Postgres real: carpetas, documentos, ciclo del preview, aislamiento entre usuarios, cascadas, serializador LaTeX. |
| `VERIFY_AI=1 npm run verify` | Lo anterior más llamadas reales a Gemini (consume cuota del free tier). |
| `npm run verify:http` | Rutas HTTP y Auth.js de verdad: signup, login, cookies de sesión, 401/404. Levanta y baja su propio servidor. |

Para desarrollo local no hace falta base en la nube: `npx prisma dev --name ainotes` levanta un Postgres local gratis.

## Pendiente / próximos pasos

Ver tareas activas en la sesión de desarrollo. A alto nivel, falta:
1. Provisionar Postgres (Neon) y Blob en Vercel (dashboard) y correr la primera migración.
2. Pantalla de login/signup (email+password).
3. Pantalla de Documentos: árbol de carpetas tipo Notion + crear carpeta (nombre+color) + crear documento.
4. Vista de Workspace: chat con preview embebido + vista de Documento (modo lectura/edición) con TipTap+KaTeX.
5. Selección de contenido del Documento para editar con IA.
6. Export PDF y export LaTeX.
