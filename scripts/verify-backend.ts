/**
 * End-to-end backend check against a real database.
 *
 *   npm run verify
 *
 * Creates a throwaway user, exercises every backend path, and deletes it again.
 * Fails loudly on the first broken assumption. Set VERIFY_AI=1 to also make a
 * real call to Gemini (costs a request against the free-tier quota).
 *
 * The env file is loaded by the runtime (`tsx --env-file`), not here: imports
 * are hoisted, so a `dotenv.config()` in this file would run *after* the
 * Prisma client below had already read an empty DATABASE_URL.
 */
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/prisma";
import {
  createFolder,
  listTree,
  renameFolder,
  setFolderColor,
  moveFolder,
  deleteFolder,
} from "../src/lib/folders";
import {
  createDocument,
  getDocument,
  updateDocumentContent,
  renameDocument,
  moveDocument,
  deleteDocument,
} from "../src/lib/documents";
import {
  listMessages,
  sendMessage,
  acceptProposal,
  discardProposal,
  updateProposal,
} from "../src/lib/chat";
import { blocksToDoc, appendDoc, replaceRange, sliceRange, docToPlainText, parseBlocks } from "../src/lib/proposal";
import { toLatexDocument, toLatexBody, escapeLatex, type TipTapNode } from "../src/lib/latex";
import { EMPTY_DOC } from "../src/lib/documents";

let passed = 0;

function check(label: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ok  ${label}`);
}

async function checkAsync(label: string, fn: () => Promise<void>) {
  await fn();
  passed += 1;
  console.log(`  ok  ${label}`);
}

/** Asserts the call rejects, and that it rejects for the expected reason. */
async function rejects(label: string, fn: () => Promise<unknown>, expected: RegExp) {
  await assert.rejects(fn, (error: Error) => {
    assert.match(error.message, expected);
    return true;
  });
  passed += 1;
  console.log(`  ok  ${label}`);
}

async function main() {
  console.log("\n=== Pure functions (no database) ===");

  check("escapeLatex escapes LaTeX metacharacters", () => {
    assert.equal(escapeLatex("100% & $5_x"), "100\\% \\& \\$5\\_x");
    assert.equal(escapeLatex("a\\b"), "a\\textbackslash{}b");
  });

  check("blocksToDoc splits inline math out of paragraphs", () => {
    const doc = blocksToDoc([
      { type: "heading", level: 2, text: "Rolle" },
      { type: "paragraph", text: "sea $f(x)$ continua en $[a,b]$." },
      { type: "math", latex: "f'(c)=0" },
    ]);
    assert.equal(doc.content?.length, 3);

    const paragraph = doc.content![1];
    // "sea ", math, " continua en ", math, "."
    assert.equal(paragraph.content?.length, 5);
    assert.equal(paragraph.content![1].type, "inlineMath");
    assert.equal(paragraph.content![1].attrs?.latex, "f(x)");
    assert.equal(paragraph.content![3].attrs?.latex, "[a,b]");
    assert.equal(doc.content![2].type, "blockMath");
  });

  check("toLatexDocument emits a compilable document", () => {
    const tex = toLatexDocument(
      blocksToDoc([
        { type: "heading", level: 1, text: "Clase 7" },
        { type: "paragraph", text: "Sea $f$ continua." },
        { type: "math", latex: "f'(c) = 0" },
      ]),
      "Análisis I & II",
    );
    assert.match(tex, /\\documentclass/);
    assert.match(tex, /\\section\{Clase 7\}/);
    assert.match(tex, /Sea \$f\$ continua\./);
    assert.match(tex, /\\\[\nf'\(c\) = 0\n\\\]/);
    // The title goes through escaping, the math does not.
    assert.match(tex, /\\title\{Análisis I \\& II\}/);
    assert.match(tex, /\\end\{document\}/);
  });

  check("toLatexBody handles lists and marks", () => {
    const doc: TipTapNode = {
      type: "doc",
      content: [
        {
          type: "bulletList",
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "uno", marks: [{ type: "bold" }] }] }] },
          ],
        },
      ],
    };
    const tex = toLatexBody(doc);
    assert.match(tex, /\\begin\{itemize\}/);
    assert.match(tex, /\\item \\textbf\{uno\}/);
  });

  check("replaceRange swaps exactly the selected blocks", () => {
    const base = blocksToDoc([
      { type: "paragraph", text: "a" },
      { type: "paragraph", text: "b" },
      { type: "paragraph", text: "c" },
    ]);
    const replacement = blocksToDoc([{ type: "paragraph", text: "B!" }]);

    const result = replaceRange(base, replacement, 1, 2);
    assert.equal(result.content?.length, 3);
    assert.equal(docToPlainText(result).trim(), "a\nB!\nc");
  });

  check("replaceRange clamps a range that outgrew the document", () => {
    const base = blocksToDoc([{ type: "paragraph", text: "a" }]);
    const replacement = blocksToDoc([{ type: "paragraph", text: "z" }]);
    // Selection pointed at blocks that no longer exist.
    const result = replaceRange(base, replacement, 5, 9);
    assert.equal(docToPlainText(result).trim(), "a\nz");
  });

  check("sliceRange extracts the selected blocks", () => {
    const base = blocksToDoc([
      { type: "paragraph", text: "a" },
      { type: "paragraph", text: "b" },
      { type: "paragraph", text: "c" },
    ]);
    assert.equal(docToPlainText(sliceRange(base, 1, 3)).trim(), "b\nc");
  });

  check("appendDoc concatenates without mutating the base", () => {
    const base = blocksToDoc([{ type: "paragraph", text: "a" }]);
    const merged = appendDoc(base, blocksToDoc([{ type: "paragraph", text: "b" }]));
    assert.equal(merged.content?.length, 2);
    assert.equal(base.content?.length, 1);
  });

  check("parseBlocks rejects malformed input", () => {
    assert.throws(() => parseBlocks("nope"), /lista de bloques/);
    assert.throws(() => parseBlocks([{ type: "math" }]), /latex/);
    assert.throws(() => parseBlocks([{ type: "paragraph" }]), /text/);
    // Unknown types fall back to paragraph rather than throwing.
    assert.equal(parseBlocks([{ type: "weird", text: "x" }])[0].type, "paragraph");
  });

  console.log("\n=== Database ===");

  const stamp = Date.now();
  const email = `verify-${stamp}@example.test`;
  const otherEmail = `intruder-${stamp}@example.test`;

  const user = await prisma.user.create({
    data: { email, password: await bcrypt.hash("contraseña-de-prueba", 12) },
  });
  const intruder = await prisma.user.create({ data: { email: otherEmail } });

  try {
    await checkAsync("password hash verifies and rejects the wrong password", async () => {
      const stored = await prisma.user.findUniqueOrThrow({ where: { email } });
      assert.ok(stored.password);
      assert.equal(await bcrypt.compare("contraseña-de-prueba", stored.password!), true);
      assert.equal(await bcrypt.compare("otra-cosa", stored.password!), false);
      // The hash must never be the plaintext.
      assert.notEqual(stored.password, "contraseña-de-prueba");
    });

    let algebra = await createFolder(user.id, { name: "Análisis I", color: "BLUE" });
    const clase = await createFolder(user.id, { name: "Clase 7", parentId: algebra.id });

    await checkAsync("nested folders build a tree", async () => {
      const tree = await listTree(user.id);
      assert.equal(tree.length, 1);
      assert.equal(tree[0].name, "Análisis I");
      assert.equal(tree[0].color, "BLUE");
      assert.equal(tree[0].children.length, 1);
      assert.equal(tree[0].children[0].name, "Clase 7");
    });

    await checkAsync("folder rename and recolor persist", async () => {
      await renameFolder(user.id, algebra.id, "  Análisis Matemático I  ");
      algebra = await setFolderColor(user.id, algebra.id, "PURPLE");
      assert.equal(algebra.name, "Análisis Matemático I", "name should be trimmed");
      assert.equal(algebra.color, "PURPLE");
    });

    await rejects(
      "a folder cannot be moved inside its own descendant",
      () => moveFolder(user.id, algebra.id, clase.id),
      /dentro de sí misma/,
    );

    await rejects(
      "a folder cannot be moved into itself",
      () => moveFolder(user.id, algebra.id, algebra.id),
      /dentro de sí misma/,
    );

    await rejects(
      "empty folder names are rejected",
      () => createFolder(user.id, { name: "   " }),
      /no puede estar vacío/,
    );

    await rejects(
      "another user's folder is invisible",
      () => renameFolder(intruder.id, algebra.id, "robada"),
      /no encontrada/,
    );

    const doc = await createDocument(user.id, { name: "Teoremas del valor medio", folderId: clase.id });

    await checkAsync("a new document starts empty", async () => {
      const fetched = await getDocument(user.id, doc.id);
      assert.deepEqual(fetched.content, EMPTY_DOC);
      assert.equal(fetched.folderId, clase.id);
    });

    await rejects(
      "a document cannot be created in another user's folder",
      () => createDocument(intruder.id, { name: "x", folderId: clase.id }),
      /Carpeta no encontrada/,
    );

    await rejects(
      "another user's document is invisible",
      () => getDocument(intruder.id, doc.id),
      /no encontrado/,
    );

    await checkAsync("document content round-trips through Postgres JSON", async () => {
      const content = blocksToDoc([
        { type: "heading", level: 1, text: "Clase 7" },
        { type: "paragraph", text: "Sea $f:[a,b]\\to\\mathbb{R}$ continua." },
      ]);
      await updateDocumentContent(user.id, doc.id, content);
      const fetched = await getDocument(user.id, doc.id);
      // Backslashes in LaTeX are the classic thing to get mangled in transit.
      assert.deepEqual(fetched.content, content);
      assert.match(JSON.stringify(fetched.content), /\\\\to/);
    });

    await checkAsync("document rename and move persist", async () => {
      await renameDocument(user.id, doc.id, "Valor medio");
      const moved = await moveDocument(user.id, doc.id, algebra.id);
      assert.equal(moved.name, "Valor medio");
      assert.equal(moved.folderId, algebra.id);
      await moveDocument(user.id, doc.id, clase.id);
    });

    // ---- the preview lifecycle, without spending an AI request ----

    const proposalDoc = blocksToDoc([
      { type: "heading", level: 2, text: "Teorema de Rolle" },
      { type: "math", latex: "f'(c) = 0" },
    ]);

    async function stageProposal(op: "APPEND" | "REPLACE", range?: { from: number; to: number }) {
      return prisma.chatMessage.create({
        data: {
          documentId: doc.id,
          role: "ASSISTANT",
          content: "Propuesta lista.",
          previewContent: proposalDoc as object,
          previewStatus: "PENDING",
          previewOp: op,
          previewFrom: range?.from ?? null,
          previewTo: range?.to ?? null,
        },
      });
    }

    await checkAsync("a pending proposal does NOT touch the document", async () => {
      const before = await getDocument(user.id, doc.id);
      await stageProposal("APPEND");
      const after = await getDocument(user.id, doc.id);
      assert.deepEqual(after.content, before.content, "document changed while proposal was pending");
    });

    const pending = await prisma.chatMessage.findFirstOrThrow({
      where: { documentId: doc.id, previewStatus: "PENDING" },
    });

    await checkAsync("a proposal can be edited before accepting", async () => {
      const edited = blocksToDoc([{ type: "paragraph", text: "versión corregida" }]);
      await updateProposal(user.id, pending.id, edited);
      const stored = await prisma.chatMessage.findUniqueOrThrow({ where: { id: pending.id } });
      assert.deepEqual(stored.previewContent, edited);
      assert.equal(stored.previewStatus, "PENDING", "editing must not accept it");
    });

    await checkAsync("accepting appends the proposal to the document", async () => {
      const before = await getDocument(user.id, doc.id);
      const beforeCount = (before.content as unknown as TipTapNode).content!.length;

      const updated = await acceptProposal(user.id, pending.id);
      const content = updated.content as unknown as TipTapNode;

      assert.equal(content.content!.length, beforeCount + 1);
      assert.match(docToPlainText(content), /versión corregida/);

      const message = await prisma.chatMessage.findUniqueOrThrow({ where: { id: pending.id } });
      assert.equal(message.previewStatus, "ACCEPTED");
    });

    await rejects(
      "the same proposal cannot be accepted twice",
      () => acceptProposal(user.id, pending.id),
      /ya fue resuelta/,
    );

    await checkAsync("discarding leaves the document untouched", async () => {
      const staged = await stageProposal("APPEND");
      const before = await getDocument(user.id, doc.id);

      await discardProposal(user.id, staged.id);

      const after = await getDocument(user.id, doc.id);
      assert.deepEqual(after.content, before.content);
      const message = await prisma.chatMessage.findUniqueOrThrow({ where: { id: staged.id } });
      assert.equal(message.previewStatus, "DISCARDED");
    });

    await checkAsync("a REPLACE proposal overwrites the selected blocks", async () => {
      await updateDocumentContent(
        user.id,
        doc.id,
        blocksToDoc([
          { type: "paragraph", text: "intro" },
          { type: "paragraph", text: "viejo" },
          { type: "paragraph", text: "cierre" },
        ]),
      );

      const staged = await stageProposal("REPLACE", { from: 1, to: 2 });
      await updateProposal(user.id, staged.id, blocksToDoc([{ type: "paragraph", text: "nuevo" }]));

      const updated = await acceptProposal(user.id, staged.id);
      const text = docToPlainText(updated.content as unknown as TipTapNode).trim();

      assert.equal(text, "intro\nnuevo\ncierre");
      assert.doesNotMatch(text, /viejo/, "the replaced block should be gone");
    });

    await rejects(
      "another user cannot accept a proposal",
      async () => {
        const staged = await stageProposal("APPEND");
        return acceptProposal(intruder.id, staged.id);
      },
      /no encontrado/,
    );

    await checkAsync("messages come back in chronological order", async () => {
      const messages = await listMessages(user.id, doc.id);
      assert.ok(messages.length >= 4);
      for (let i = 1; i < messages.length; i += 1) {
        assert.ok(
          messages[i].createdAt >= messages[i - 1].createdAt,
          "messages out of order",
        );
      }
    });

    await rejects(
      "an empty instruction is rejected before reaching the model",
      () => sendMessage(user.id, doc.id, "   "),
      /no puede estar vacía/,
    );

    // ---- cascades ----

    await checkAsync("deleting a folder cascades to subfolders and documents", async () => {
      const doomed = await createFolder(user.id, { name: "Descartable" });
      const child = await createFolder(user.id, { name: "Hija", parentId: doomed.id });
      const childDoc = await createDocument(user.id, { name: "Nota", folderId: child.id });

      await deleteFolder(user.id, doomed.id);

      assert.equal(await prisma.folder.count({ where: { id: child.id } }), 0);
      assert.equal(await prisma.document.count({ where: { id: childDoc.id } }), 0);
    });

    await checkAsync("deleting a document cascades to its chat messages", async () => {
      const temp = await createDocument(user.id, { name: "Temporal", folderId: clase.id });
      await prisma.chatMessage.create({
        data: { documentId: temp.id, role: "USER", content: "hola" },
      });

      await deleteDocument(user.id, temp.id);

      assert.equal(await prisma.chatMessage.count({ where: { documentId: temp.id } }), 0);
    });

    // ---- optional: a real call to Gemini ----

    if (process.env.VERIFY_AI === "1") {
      console.log("\n=== Gemini (llamada real) ===");

      await checkAsync("the model asks instead of inventing when the request is vague", async () => {
        const fresh = await createDocument(user.id, { name: "Prueba IA", folderId: clase.id });
        const { assistantMessage } = await sendMessage(user.id, fresh.id, "agregá el teorema");

        console.log(`      → "${assistantMessage.content}"`);
        assert.equal(
          assistantMessage.previewStatus,
          null,
          "an ambiguous request should produce a question, not a proposal",
        );

        const after = await getDocument(user.id, fresh.id);
        assert.deepEqual(after.content, EMPTY_DOC, "the document must stay untouched");
      });

      await checkAsync("a concrete request produces a pending proposal with LaTeX", async () => {
        const fresh = await createDocument(user.id, { name: "Prueba IA 2", folderId: clase.id });
        const { assistantMessage } = await sendMessage(
          user.id,
          fresh.id,
          "Escribí el enunciado del teorema de Rolle, sin demostración.",
        );

        assert.equal(assistantMessage.previewStatus, "PENDING");
        assert.equal(assistantMessage.previewOp, "APPEND");

        const preview = assistantMessage.previewContent as unknown as TipTapNode;
        const text = docToPlainText(preview);
        console.log(`      → ${text.trim().split("\n").slice(0, 3).join(" / ")}`);

        assert.ok(preview.content!.length > 0, "proposal should not be empty");
        assert.match(text, /\$/, "expected LaTeX math in the proposal");

        // Still pending: the document must not have moved.
        const after = await getDocument(user.id, fresh.id);
        assert.deepEqual(after.content, EMPTY_DOC);
      });

      await checkAsync("editing a selection produces a REPLACE proposal", async () => {
        const fresh = await createDocument(user.id, { name: "Prueba IA 3", folderId: clase.id });
        await updateDocumentContent(
          user.id,
          fresh.id,
          blocksToDoc([
            { type: "heading", level: 2, text: "Teorema de Rolle" },
            { type: "paragraph", text: "Sea $f$ una funcion continua en $[a,b]$." },
            { type: "paragraph", text: "Interpretación geométrica pendiente." },
          ]),
        );

        const { assistantMessage } = await sendMessage(
          user.id,
          fresh.id,
          "Corregí la ortografía de este fragmento.",
          { selection: { from: 1, to: 2 } },
        );

        assert.equal(assistantMessage.previewStatus, "PENDING");
        assert.equal(assistantMessage.previewOp, "REPLACE");
        assert.equal(assistantMessage.previewFrom, 1);
        assert.equal(assistantMessage.previewTo, 2);

        const updated = await acceptProposal(user.id, assistantMessage.id);
        const text = docToPlainText(updated.content as unknown as TipTapNode);
        console.log(`      → ${text.trim().split("\n")[1]}`);

        // The blocks around the selection must survive untouched.
        assert.match(text, /Teorema de Rolle/);
        assert.match(text, /Interpretación geométrica pendiente/);
        assert.equal(
          (updated.content as unknown as TipTapNode).content!.length,
          3,
          "replacing one block should not change the block count",
        );
      });
    } else {
      console.log("\n(IA omitida — VERIFY_AI=1 para incluir una llamada real a Gemini)");
    }
  } finally {
    // Cascades from User take the folders, documents and messages with them.
    await prisma.user.deleteMany({ where: { id: { in: [user.id, intruder.id] } } });
  }

  console.log(`\n${passed} verificaciones OK\n`);
}

main()
  .catch((error) => {
    console.error("\nFALLÓ:", error.message);
    console.error(error.stack?.split("\n").slice(1, 4).join("\n"));
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
