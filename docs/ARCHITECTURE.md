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

## Preguntas ya resueltas (para no volver a discutirlas)

- **¿Por qué no LaTeX compilado real para el PDF?** Simplicidad para el MVP: renderizar el mismo HTML+KaTeX que ya se ve en pantalla es mucho menos trabajo que mantener un motor LaTeX (Tectonic) en el servidor, y da fidelidad visual equivalente. Se puede migrar más adelante si hace falta 100% fidelidad de publicación.
- **¿Por qué Gemini 3 Flash y no Claude/GPT?** Requisito explícito de costo cero. Gemini 3 Flash es la opción gratis con mejor consistencia de instrucciones entre las disponibles sin tarjeta.
- **¿Por qué JWT y no sesiones de base de datos?** No es una preferencia, es una limitación de Auth.js: el provider de Credentials no soporta el adapter de sesiones en base de datos.
- **¿Por qué carpetas anidadas y no "Materias" fijas?** El usuario pidió una jerarquía tipo sistema de archivos (carpetas dentro de carpetas, con nombre y color), más general que el ejemplo plano de `info.md`.

## Pendiente / próximos pasos

Ver tareas activas en la sesión de desarrollo. A alto nivel, falta:
1. Provisionar Postgres (Neon) y Blob en Vercel (dashboard) y correr la primera migración.
2. Pantalla de login/signup (email+password).
3. Pantalla de Documentos: árbol de carpetas tipo Notion + crear carpeta (nombre+color) + crear documento.
4. Vista de Workspace: chat con preview embebido + vista de Documento (modo lectura/edición) con TipTap+KaTeX.
5. Selección de contenido del Documento para editar con IA.
6. Export PDF y export LaTeX.
