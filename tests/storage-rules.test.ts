import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The document paths passed to firestore.get() and firestore.exists(). */
function firestorePaths(text: string) {
  const paths = new Set<string>();
  for (const match of text.matchAll(/firestore\.(?:get|exists)\(/g)) {
    let depth = 1,
      end = match.index + match[0].length;
    for (; end < text.length && depth > 0; end += 1)
      depth += text[end] === "(" ? 1 : text[end] === ")" ? -1 : 0;
    paths.add(
      text.slice(match.index + match[0].length, end - 1).replace(/\s+/g, ""),
    );
  }
  return paths;
}

/* Cloud Storage rules may read at most two Firestore documents in one
 * evaluation; a third read makes every request fail with "permission denied".
 * The Storage emulator doesn't enforce this, so the rules tests can't catch it. */
test("each storage rule reads at most two Firestore documents", () => {
  const rules = readFileSync(join(process.cwd(), "storage.rules"), "utf8");
  const blocks = rules.split(/\n\s*match \//).slice(1);
  assert.ok(blocks.length > 3);
  for (const block of blocks) {
    const name = block.slice(0, block.indexOf("{")).trim();
    const paths = firestorePaths(block);
    assert.ok(
      paths.size <= 2,
      `/${name} reads ${paths.size} Firestore documents: ${[...paths].join(", ")}`,
    );
  }
});

test("the counter sees each distinct document once", () => {
  assert.deepEqual(
    [
      ...firestorePaths(
        "firestore.get(/databases/(default)/documents/a/$(x)).data && firestore.get(/databases/(default)/documents/a/$(x)).data.y && firestore.exists(/databases/(default)/documents/b/$(y))",
      ),
    ],
    [
      "/databases/(default)/documents/a/$(x)",
      "/databases/(default)/documents/b/$(y)",
    ],
  );
});
