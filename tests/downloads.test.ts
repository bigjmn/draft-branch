import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findDesktopDownloads } from "../src/lib/downloads";

/* Without a list of released installers unless a test gives one. */
const none = join(tmpdir(), "no-such-downloads-list.json");
const find = (directory: string, manifest = none) =>
  findDesktopDownloads(directory, manifest);

function folder(files: Record<string, number>) {
  const directory = mkdtempSync(join(tmpdir(), "draftbranch-downloads-"));
  for (const [name, bytes] of Object.entries(files))
    writeFileSync(join(directory, name), Buffer.alloc(bytes));
  return directory;
}

test("no downloads folder means nothing is offered", () => {
  assert.deepEqual(find(join(tmpdir(), "no-such-folder-here")), {});
  assert.deepEqual(find(folder({})), {});
});

test("installers in the folder become download links", () => {
  const found = find(
    folder({
      "DraftBranch-0.1.0-mac-universal.dmg": 2_600_000,
      "DraftBranch-0.1.0-win-x64.exe": 1_400_000,
    }),
  );
  assert.deepEqual(found, {
    mac: {
      href: "/downloads/DraftBranch-0.1.0-mac-universal.dmg",
      version: "0.1.0",
      size: "3 MB",
    },
    windows: {
      href: "/downloads/DraftBranch-0.1.0-win-x64.exe",
      version: "0.1.0",
      size: "1 MB",
    },
  });
});

test("one platform can be offered without the other", () => {
  const found = find(folder({ "DraftBranch-0.1.0-win-x64.exe": 1_000_000 }));
  assert.equal(found.mac, undefined);
  assert.equal(found.windows?.version, "0.1.0");
});

test("the newest version wins, compared as numbers", () => {
  const found = find(
    folder({
      "DraftBranch-0.9.0-mac-universal.dmg": 1_000_000,
      "DraftBranch-0.10.0-mac-arm64.dmg": 1_000_000,
      "DraftBranch-0.2.5-mac-universal.dmg": 1_000_000,
      "DraftBranch-1.0.0-beta.2-win-x64.exe": 1_000_000,
      "DraftBranch-0.9.9-win-x64.exe": 1_000_000,
    }),
  );
  assert.equal(found.mac?.href, "/downloads/DraftBranch-0.10.0-mac-arm64.dmg");
  assert.equal(found.mac?.version, "0.10.0");
  assert.equal(found.windows?.version, "1.0.0-beta.2");
});

test("other files, empty files and folders are ignored", () => {
  const directory = folder({
    "DraftBranch-0.1.0-mac-universal.dmg": 0,
    "DraftBranch-0.1.0-win-x64.exe.blockmap": 5000,
    "DraftBranch-0.1.0-linux-x86_64.AppImage": 5000,
    "Something-0.1.0-win-x64.exe": 5000,
    "DraftBranch-mac.dmg": 5000,
    "notes.txt": 10,
  });
  mkdirSync(join(directory, "DraftBranch-9.9.9-win-x64.exe"));
  const found = find(directory);
  assert.equal(found.mac, undefined);
  assert.equal(found.windows, undefined);
});

function list(manifest: unknown) {
  const file = join(
    mkdtempSync(join(tmpdir(), "draftbranch-list-")),
    "downloads.json",
  );
  writeFileSync(file, JSON.stringify(manifest));
  return file;
}
const released = {
  mac: {
    file: "DraftBranch-0.2.0-mac-universal.dmg",
    version: "0.2.0",
    bytes: 224_916_500,
    url: "https://github.com/me/repo/releases/download/v0.2.0/DraftBranch-0.2.0-mac-universal.dmg",
  },
  windows: {
    file: "DraftBranch-0.2.0-win-x64.exe",
    version: "0.2.0",
    bytes: 122_074_081,
    url: "https://github.com/me/repo/releases/download/v0.2.0/DraftBranch-0.2.0-win-x64.exe",
  },
};

test("a deployed site links to the installers listed on the GitHub release", () => {
  assert.deepEqual(
    find(join(tmpdir(), "no-such-folder-here"), list(released)),
    {
      mac: {
        href: released.mac.url,
        version: "0.2.0",
        size: "225 MB",
      },
      windows: {
        href: released.windows.url,
        version: "0.2.0",
        size: "122 MB",
      },
    },
  );
});

test("an installer in the local folder wins over the listed one", () => {
  const found = find(
    folder({ "DraftBranch-0.3.0-win-x64.exe": 1_000_000 }),
    list(released),
  );
  assert.equal(found.windows?.href, "/downloads/DraftBranch-0.3.0-win-x64.exe");
  assert.equal(found.mac?.href, released.mac.url);
});

test("broken list entries are ignored", () => {
  const found = find(
    join(tmpdir(), "no-such-folder-here"),
    list({
      mac: { ...released.mac, url: "http://example.com/x.dmg" },
      windows: { ...released.windows, file: "setup.exe" },
    }),
  );
  assert.deepEqual(found, {});
  assert.deepEqual(
    find(join(tmpdir(), "no-such-folder-here"), list("not a list")),
    {},
  );
});

test("the committed list points at this repository's v0.1.0 release", () => {
  const found = findDesktopDownloads(join(tmpdir(), "no-such-folder-here"));
  assert.match(
    found.mac?.href ?? "",
    /^https:\/\/github\.com\/bigjmn\/draft-branch\/releases\/download\/v\d+\.\d+\.\d+\/DraftBranch-[\d.]+-mac-universal\.dmg$/,
  );
  assert.ok(found.windows?.href.endsWith("-win-x64.exe"));
});
