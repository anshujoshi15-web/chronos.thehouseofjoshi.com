const { keccak256 } = require("viem");
const manifest = require("./runtime.json");
function matchesRuntime(code) {
  if (!code || code.length !== 2 + 2 * manifest.size) return false;
  for (const { start, length } of manifest.slots) {
    const offset = 2 + start * 2;
    code =
      code.slice(0, offset) +
      "0".repeat(length * 2) +
      code.slice(offset + length * 2);
  }
  return keccak256(code) === manifest.hash;
}
module.exports = { matchesRuntime };
