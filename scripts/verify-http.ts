/**
 * Verifies the HTTP layer: signup, credentials login, session cookies, and
 * every API route behind them.
 *
 *   npm run verify:http
 *
 * Reuses a dev server if one is already up, otherwise starts its own and shuts
 * it down afterwards. Reuse isn't just an optimisation: Next refuses to run a
 * second `next dev` for the same project directory, so spawning would fail
 * outright whenever the preview server is running.
 *
 * Point it somewhere else with VERIFY_BASE_URL.
 *
 * This is the only check that exercises Auth.js for real — the domain-level
 * suite (`npm run verify`) calls the library functions directly and never sees
 * a cookie.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { prisma } from "../src/lib/prisma";

const PORT = 3111;
const BASE = process.env.VERIFY_BASE_URL ?? `http://127.0.0.1:${PORT}`;

let passed = 0;

async function check(label: string, fn: () => Promise<void>) {
  await fn();
  passed += 1;
  console.log(`  ok  ${label}`);
}

/** Minimal cookie jar — enough for one session across a handful of requests. */
const jar = new Map<string, string>();

function storeCookies(response: Response) {
  for (const raw of response.headers.getSetCookie()) {
    const [pair] = raw.split(";");
    const index = pair.indexOf("=");
    const name = pair.slice(0, index).trim();
    const value = pair.slice(index + 1).trim();
    // An expired cookie is a deletion; keeping it would send a stale session.
    if (value) jar.set(name, value);
    else jar.delete(name);
  }
}

async function request(path: string, init: RequestInit = {}) {
  const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    redirect: "manual",
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { cookie } : {}),
      ...init.headers,
    },
  });
  storeCookies(response);
  return response;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- assertions here poke at
   raw API payloads; typing them would just restate the checks below. */
async function json<T = any>(path: string, init?: RequestInit) {
  const response = await request(path, init);
  const body = (await response.json().catch(() => null)) as T;
  return { status: response.status, body: body as any };
}

/**
 * Stops the dev server *and its children*.
 *
 * `child.kill()` alone isn't enough here: on Windows we spawn through a shell,
 * so killing the process we know about leaves the actual `next dev` orphaned
 * holding the port, and the next run — or a preview server — can't bind it.
 */
function stopServer(child: ChildProcess) {
  if (process.platform === "win32" && child.pid) {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    return;
  }
  child.kill();
}

async function isUp(): Promise<boolean> {
  try {
    await fetch(`${BASE}/api/auth/csrf`);
    return true;
  } catch {
    return false;
  }
}

async function waitForServer(child: ChildProcess) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (child.exitCode !== null) throw new Error("el servidor murió al arrancar");
    if (await isUp()) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("el servidor no respondió a tiempo");
}

async function main() {
  const email = `http-${Date.now()}@example.test`;
  const password = "una-contraseña-larga";

  // Next won't run a second `next dev` for this project directory, so if one
  // is already serving BASE (e.g. the preview server), use it instead of
  // spawning — spawning would just fail.
  const reusing = process.env.VERIFY_BASE_URL !== undefined || (await isUp());
  const server = reusing
    ? null
    : spawn("npx", ["next", "dev", "--port", String(PORT)], {
        stdio: "ignore",
        shell: process.platform === "win32",
      });

  try {
    if (server) {
      console.log("levantando el servidor…");
      await waitForServer(server);
    } else {
      console.log(`reutilizando el servidor en ${BASE}`);
    }
    console.log("servidor listo\n");

    await check("una ruta protegida rechaza a quien no inició sesión", async () => {
      const { status } = await json("/api/folders");
      assert.equal(status, 401);
    });

    await check("signup crea la cuenta", async () => {
      const { status, body } = await json("/api/signup", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      assert.equal(status, 201);
      assert.equal(body.user.email, email);
    });

    await check("signup rechaza un email repetido", async () => {
      const { status } = await json("/api/signup", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      assert.equal(status, 409);
    });

    await check("signup rechaza una contraseña corta", async () => {
      const { status } = await json("/api/signup", {
        method: "POST",
        body: JSON.stringify({ email: `x-${Date.now()}@example.test`, password: "corta" }),
      });
      assert.equal(status, 400);
    });

    // --- Auth.js credentials flow: CSRF token, then the callback ---

    const { body: csrf } = await json("/api/auth/csrf");

    await check("login con la contraseña equivocada no abre sesión", async () => {
      await request("/api/auth/callback/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          csrfToken: csrf.csrfToken,
          email,
          password: "no-es-esta",
        }).toString(),
      });
      const { body: session } = await json("/api/auth/session");
      assert.ok(!session?.user, "no debería haber sesión");
    });

    await check("login con la contraseña correcta abre sesión", async () => {
      await request("/api/auth/callback/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ csrfToken: csrf.csrfToken, email, password }).toString(),
      });
      const { body: session } = await json("/api/auth/session");
      assert.equal(session?.user?.email, email);
      assert.ok(session?.user?.id, "la sesión debe exponer el id del usuario");
    });

    // --- authenticated routes ---

    let folderId = "";
    await check("POST /api/folders crea una carpeta", async () => {
      const { status, body } = await json("/api/folders", {
        method: "POST",
        body: JSON.stringify({ name: "Análisis I", color: "BLUE" }),
      });
      assert.equal(status, 200);
      assert.equal(body.color, "BLUE");
      folderId = body.id;
    });

    await check("GET /api/folders devuelve el árbol", async () => {
      const { body } = await json("/api/folders");
      assert.equal(body.length, 1);
      assert.equal(body[0].name, "Análisis I");
    });

    await check("PATCH /api/folders/[id] renombra", async () => {
      const { body } = await json(`/api/folders/${folderId}`, {
        method: "PATCH",
        body: JSON.stringify({ name: "Análisis Matemático" }),
      });
      assert.equal(body.name, "Análisis Matemático");
    });

    let documentId = "";
    await check("POST /api/documents crea un documento", async () => {
      const { status, body } = await json("/api/documents", {
        method: "POST",
        body: JSON.stringify({ name: "Clase 7", folderId }),
      });
      assert.equal(status, 200);
      documentId = body.id;
    });

    await check("PATCH /api/documents/[id] guarda el contenido", async () => {
      const content = {
        type: "doc",
        content: [
          { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Clase 7" }] },
          { type: "blockMath", attrs: { latex: "f'(c) = 0" } },
        ],
      };
      const { body } = await json(`/api/documents/${documentId}`, {
        method: "PATCH",
        body: JSON.stringify({ content }),
      });
      assert.deepEqual(body.content, content);
    });

    await check("GET /api/documents/[id]/export baja un .tex", async () => {
      const response = await request(`/api/documents/${documentId}/export`);
      assert.equal(response.status, 200);
      assert.match(response.headers.get("content-disposition") ?? "", /\.tex"/);

      const tex = await response.text();
      assert.match(tex, /\\documentclass/);
      assert.match(tex, /\\section\{Clase 7\}/);
      assert.match(tex, /f'\(c\) = 0/);
    });

    await check("un id de otro usuario devuelve 404, no 500", async () => {
      const stranger = await prisma.user.create({
        data: { email: `stranger-${Date.now()}@example.test` },
      });
      const strangerFolder = await prisma.folder.create({
        data: { name: "Ajena", ownerId: stranger.id },
      });

      const { status } = await json(`/api/folders/${strangerFolder.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: "robada" }),
      });
      assert.equal(status, 404);

      await prisma.user.delete({ where: { id: stranger.id } });
    });

    // --- el recorrido completo, exactamente como lo hace la interfaz ---

    if (process.env.VERIFY_AI === "1") {
      await check("recorrido completo: pedir → propuesta → aceptar → exportar", async () => {
        const doc = await json<{ id: string }>("/api/documents", {
          method: "POST",
          body: JSON.stringify({ name: "Recorrido", folderId }),
        }).then((response) => response.body);

        const turn = await json(`/api/documents/${doc.id}/messages`, {
          method: "POST",
          body: JSON.stringify({ instruction: "Escribí el enunciado del teorema de Bolzano, sin demostración." }),
        });
        assert.equal(turn.status, 200, `la IA falló: ${JSON.stringify(turn.body)}`);

        const proposal = turn.body.assistantMessage;
        assert.equal(proposal.previewStatus, "PENDING", "debería proponer, no preguntar");

        // Mientras está pendiente, el documento sigue vacío.
        const during = await json(`/api/documents/${doc.id}`);
        assert.equal(during.body.content.content?.length ?? 0, 0);

        const accepted = await json(`/api/proposals/${proposal.id}`, {
          method: "POST",
          body: JSON.stringify({ action: "accept" }),
        });
        assert.equal(accepted.status, 200);
        assert.ok(accepted.body.content.content.length > 0, "el documento debería tener contenido");

        // Y lo aceptado tiene que poder exportarse.
        const tex = await (await request(`/api/documents/${doc.id}/export`)).text();
        assert.match(tex, /\\documentclass/);
        assert.match(tex, /\\end\{document\}/);
        console.log(`      → ${tex.split("\n").find((line) => line.startsWith("\\section")) ?? "(sin secciones)"}`);

        // No se puede aceptar dos veces.
        const twice = await json(`/api/proposals/${proposal.id}`, {
          method: "POST",
          body: JSON.stringify({ action: "accept" }),
        });
        assert.equal(twice.status, 400);
      });
    }

    // --- páginas ---

    await check("la página del workspace renderiza el documento", async () => {
      const response = await request(`/d/${documentId}`);
      assert.equal(response.status, 200);

      const html = await response.text();
      assert.match(html, /Clase 7/, "debería mostrar el nombre del documento");
      assert.match(html, /Workspace/);
      // El contenido del documento tiene que llegar en el HTML del servidor.
      assert.match(html, /f'\(c\) = 0|f&#x27;\(c\) = 0/);
    });

    await check("la home lista los documentos recientes", async () => {
      const response = await request("/");
      assert.equal(response.status, 200);
      const html = await response.text();
      assert.match(html, /Clase 7/);
      assert.match(html, /Análisis Matemático/, "debería mostrar la carpeta");
    });

    await check("un documento ajeno da 404, no lo filtra", async () => {
      const stranger = await prisma.user.create({
        data: { email: `stranger2-${Date.now()}@example.test` },
      });
      const strangerFolder = await prisma.folder.create({
        data: { name: "Ajena", ownerId: stranger.id },
      });
      const strangerDoc = await prisma.document.create({
        data: {
          name: "Secreto",
          folderId: strangerFolder.id,
          ownerId: stranger.id,
          content: {},
        },
      });

      const response = await request(`/d/${strangerDoc.id}`);
      assert.equal(response.status, 404);
      assert.doesNotMatch(await response.text(), /Secreto/);

      await prisma.user.delete({ where: { id: stranger.id } });
    });

    await check("DELETE /api/documents/[id] borra", async () => {
      const { status } = await json(`/api/documents/${documentId}`, { method: "DELETE" });
      assert.equal(status, 200);
      const after = await json(`/api/documents/${documentId}`);
      assert.equal(after.status, 404);
    });

    // --- el middleware, ya sin sesión ---

    await check("sin sesión, una página protegida redirige a /login", async () => {
      jar.clear();

      const root = await request("/");
      assert.equal(root.status, 307);
      assert.match(root.headers.get("location") ?? "", /\/login$/);

      // Y se acuerda de a dónde iba.
      const deep = await request("/d/cualquier-cosa");
      assert.match(deep.headers.get("location") ?? "", /\/login\?next=%2Fd%2Fcualquier-cosa/);
    });

    await check("/login es público y renderiza el formulario", async () => {
      const response = await request("/login");
      assert.equal(response.status, 200);
      const html = await response.text();
      assert.match(html, /Entrá a AI Notes/);
      assert.match(html, /type="password"/);
    });

    console.log(`\n${passed} verificaciones HTTP OK\n`);
  } finally {
    if (server) stopServer(server);
    await prisma.user.deleteMany({ where: { email } });
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("\nFALLÓ:", error.message);
  process.exitCode = 1;
  process.exit(1);
});
