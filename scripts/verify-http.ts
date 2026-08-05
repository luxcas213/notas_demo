/**
 * Verifies the HTTP layer: signup, credentials login, session cookies, and
 * every API route behind them.
 *
 *   npm run verify:http
 *
 * Starts its own dev server, runs against it, and shuts it down. This is the
 * only check that exercises Auth.js for real — the domain-level suite
 * (`npm run verify`) calls the library functions directly and never sees a
 * cookie.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { prisma } from "../src/lib/prisma";

const PORT = 3111;
const BASE = `http://127.0.0.1:${PORT}`;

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

async function json(path: string, init?: RequestInit) {
  const response = await request(path, init);
  const body = await response.json().catch(() => null);
  return { status: response.status, body };
}

async function waitForServer(child: ChildProcess) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (child.exitCode !== null) throw new Error("el servidor murió al arrancar");
    try {
      await fetch(`${BASE}/api/auth/csrf`);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  throw new Error("el servidor no respondió a tiempo");
}

async function main() {
  const email = `http-${Date.now()}@example.test`;
  const password = "una-contraseña-larga";

  console.log("levantando el servidor…");
  const server = spawn("npx", ["next", "dev", "--port", String(PORT)], {
    stdio: "ignore",
    shell: process.platform === "win32",
  });

  try {
    await waitForServer(server);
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

    await check("DELETE /api/documents/[id] borra", async () => {
      const { status } = await json(`/api/documents/${documentId}`, { method: "DELETE" });
      assert.equal(status, 200);
      const after = await json(`/api/documents/${documentId}`);
      assert.equal(after.status, 404);
    });

    console.log(`\n${passed} verificaciones HTTP OK\n`);
  } finally {
    server.kill();
    await prisma.user.deleteMany({ where: { email } });
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("\nFALLÓ:", error.message);
  process.exitCode = 1;
  process.exit(1);
});
