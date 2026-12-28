const fs = require("fs"),
  path = require("path"),
  solc = require("solc");
function compile(extra = {}) {
  const input = {
    language: "Solidity",
    sources: {
      "JoshiChronosVault.sol": {
        content: fs.readFileSync(
          path.join(__dirname, "../contracts/JoshiChronosVault.sol"),
          "utf8",
        ),
      },
      ...extra,
    },
    settings: {
      viaIR: true,
      evmVersion: "shanghai",
      optimizer: { enabled: true, runs: 200 },
      outputSelection: {
        "*": {
          "*": [
            "abi",
            "evm.bytecode.object",
            "evm.deployedBytecode.object",
            "evm.deployedBytecode.immutableReferences",
          ],
        },
      },
    },
  };
  if (require.main === module) {
    fs.mkdirSync("artifacts", { recursive: true });
  }
  const out = JSON.parse(
    solc.compile(JSON.stringify(input), {
      import: (p) => {
        try {
          const contents = fs.readFileSync(require.resolve(p), "utf8");
          if (require.main === module) input.sources[p] = { content: contents };
          return { contents };
        } catch {
          return { error: "Import not found: " + p };
        }
      },
    }),
  );
  const errors = (out.errors || []).filter((e) => e.severity === "error");
  if (errors.length)
    throw Error(errors.map((e) => e.formattedMessage).join("\n"));
  if (require.main === module)
    fs.writeFileSync("artifacts/standard-input.json", JSON.stringify(input));
  return out.contracts;
}
module.exports = { compile };
if (require.main === module) {
  const c = compile()["JoshiChronosVault.sol"].JoshiChronosVault;
  fs.mkdirSync("artifacts", { recursive: true });
  fs.writeFileSync(
    "artifacts/JoshiChronosVault.json",
    JSON.stringify(c, null, 2),
  );
  fs.writeFileSync("lib/abi.json", JSON.stringify(c.abi));
  const { object, immutableReferences } = c.evm.deployedBytecode;
  const slots = Object.values(immutableReferences).flat();
  if (object.length / 2 > 24576) throw Error("Contract exceeds EIP-170");
  const manifest = {
    hash: require("ethers").keccak256("0x" + object),
    size: object.length / 2,
    slots,
  };
  fs.writeFileSync("lib/runtime.json", JSON.stringify(manifest));
  console.log(
    solc.version(),
    manifest.size,
    "runtime bytes",
    slots.length,
    "immutable locations",
  );
}
