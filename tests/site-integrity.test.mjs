import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const pages = [
  "index.html",
  "about.html",
  "masar.html",
  "academy.html",
  "intelligence.html",
  "store.html",
  "contact.html",
];

function readRepoFile(relativePath) {
  const absolutePath = resolve(root, relativePath);
  assert.ok(absolutePath.startsWith(root), `Path escapes repository: ${relativePath}`);
  assert.ok(existsSync(absolutePath), `Missing local file: ${relativePath}`);
  return readFileSync(absolutePath, "utf8");
}

function collectIds(html) {
  return [...html.matchAll(/\bid=["']([^"']+)["']/g)].map((match) => match[1]);
}

function collectLocalReferences(html) {
  return [...html.matchAll(/\b(?:href|src)=["']([^"']+)["']/g)]
    .map((match) => match[1])
    .filter((value) => value && !/^(?:[a-z][a-z\d+.-]*:|\/\/|data:)/i.test(value));
}

test("all official pages have Arabic RTL document metadata and one primary heading", () => {
  for (const page of pages) {
    const html = readRepoFile(page);
    assert.match(html, /<html\b[^>]*\blang=["']ar["']/i, `${page}: Arabic language is required`);
    assert.match(html, /<html\b[^>]*\bdir=["']rtl["']/i, `${page}: RTL direction is required`);
    assert.match(html, /<meta\s+name=["']viewport["']/i, `${page}: viewport metadata is required`);
    assert.match(html, /<title>\s*[^<]+\s*<\/title>/i, `${page}: title is required`);
    assert.match(html, /<link\b[^>]*\brel=["']canonical["']/i, `${page}: canonical URL is required`);
    assert.equal((html.match(/<h1\b/gi) ?? []).length, 1, `${page}: exactly one h1 is required`);
  }
});

test("page IDs are unique and every local href/src target exists", () => {
  const documents = Object.fromEntries(pages.map((page) => [page, readRepoFile(page)]));
  const idsByPage = {};

  for (const [page, html] of Object.entries(documents)) {
    const ids = collectIds(html);
    assert.equal(new Set(ids).size, ids.length, `${page}: duplicate id attribute`);
    idsByPage[page] = new Set(ids);
  }

  for (const [page, html] of Object.entries(documents)) {
    for (const reference of collectLocalReferences(html)) {
      const [pathPart = "", fragment = ""] = reference.split("#", 2);
      const targetPath = pathPart.split("?")[0] || page;
      const targetFile = resolve(root, targetPath);
      assert.ok(targetFile.startsWith(root), `${page}: unsafe local reference ${reference}`);
      assert.ok(existsSync(targetFile), `${page}: missing local target ${reference}`);

      if (fragment && pages.includes(targetPath)) {
        assert.ok(
          idsByPage[targetPath].has(decodeURIComponent(fragment)),
          `${page}: missing fragment target ${reference}`,
        );
      }
    }
  }
});

test("homepage mobile navigation has a connected accessible control", () => {
  const html = readRepoFile("index.html");
  const toggle = html.match(/<button\\b[^>]*id=["']mobile-menu-toggle["'][^>]*>/i)?.[0] ?? "";
  assert.ok(toggle, "mobile menu toggle must exist");
  assert.match(toggle, /aria-expanded=["']false["']/i);
  assert.match(toggle, /aria-controls=["']primary-navigation["']/i);
  assert.match(html, /id=["']primary-navigation["']/i);
});

test("sitemap contains every official page and robots.txt points to it", () => {
  const sitemap = readRepoFile("sitemap.xml");
  const robots = readRepoFile("robots.txt");
  const locations = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1]);

  assert.equal(locations.length, pages.length, "sitemap must list each official page exactly once");
  for (const page of pages) {
    const expectedPath = page === "index.html" ? "/" : `/${page}`;
    assert.ok(
      locations.some((location) => new URL(location).pathname === expectedPath),
      `sitemap is missing ${expectedPath}`,
    );
  }
  assert.match(robots, /^Sitemap:\s*https?:\/\/\S+\/sitemap\.xml\s*$/m);
});
