const fs = require("node:fs");
const solc = require("solc");
const assert = require("node:assert/strict");
const result = JSON.parse(
  solc.compile(fs.readFileSync("artifacts/standard-input.json", "utf8")),
);
const compiled = result.contracts["JoshiChronosVault.sol"].JoshiChronosVault;
const expected = require("../artifacts/JoshiChronosVault.json");
assert.deepEqual(compiled.abi, expected.abi);
assert(
  compiled.evm.bytecode.object === expected.evm.bytecode.object,
  "Creation bytecode mismatch",
);
assert(
  compiled.evm.deployedBytecode.object === expected.evm.deployedBytecode.object,
  "Runtime mismatch",
);
// AST IDs depend on source ordering. Compare the offsets in the actual deployed code.
function slots(c) {
  return Object.values(c.evm.deployedBytecode.immutableReferences)
    .flat()
    .sort((a, b) => a.start - b.start);
}
assert.deepEqual(slots(compiled), slots(expected));
console.log(
  "Explorer input reproduced ABI, creation code, runtime and immutable locations.",
);
