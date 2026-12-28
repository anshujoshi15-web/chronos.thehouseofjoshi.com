const fs = require("node:fs");
const assert = require("node:assert/strict");
const read = (path) => fs.readFileSync("out" + path + "index.html", "utf8");
const links = (html) =>
  Array.from(html.matchAll(/<a [^>]*href="([^"]+)"/g), (m) => m[1]);
const footer = (html) => links(html.match(/<footer[^>]*>(.*?)<\/footer>/s)[1]);
const expected = footer(read("/"));
const paths = new Set(expected.filter((x) => x.startsWith("/")));
assert.equal(paths.size, 14);
for (const route of paths) {
  const page = read(route);
  assert.equal((page.match(/<footer/g) || []).length, 1);
  assert.deepEqual(footer(page), expected);
  for (const link of links(page).filter((x) => x.startsWith("/"))) {
    const [path, id] = link.split("#");
    const html = read(path);
    if (id) assert(html.includes('id="' + id + '"'), link);
  }
}
assert(read("/").includes("Grace"));
assert(read("/admin/").includes("House fee ledger"));
assert(read("/fees/").includes("0.5%"));
console.log("Verified " + paths.size + " routes and internal links.");
