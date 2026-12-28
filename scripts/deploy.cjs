const { JsonRpcProvider, Wallet, ContractFactory } = require("ethers");
const { compile } = require("./compile.cjs");
const { matchesRuntime } = require("../lib/verify.cjs");
const house = require("../lib/house.json");
async function main() {
  const {
    RPC_URL,
    DEPLOYER_PRIVATE_KEY,
    EXPECTED_CHAIN_ID,
    CONFIRM_FEE_RECIPIENT,
    CREATION_FEE_WEI,
    NFT_FEE_WEI,
  } = process.env;
  if (!RPC_URL || !DEPLOYER_PRIVATE_KEY || !EXPECTED_CHAIN_ID)
    throw Error("Missing deployment environment");
  const provider = new JsonRpcProvider(RPC_URL);
  const { chainId } = await provider.getNetwork();
  if (
    chainId !== BigInt(EXPECTED_CHAIN_ID) ||
    ![11155111n, 1n, 8453n, 137n].includes(chainId)
  )
    throw Error("Wrong network");
  if (CONFIRM_FEE_RECIPIENT !== house.recipient)
    throw Error("Confirm the immutable House address");
  if (chainId !== 11155111n && (!CREATION_FEE_WEI || !NFT_FEE_WEI))
    throw Error("Explicit production fees required");
  const args = [
    house.recipient,
    CREATION_FEE_WEI ?? house.creation,
    NFT_FEE_WEI ?? house.nft,
  ];
  if (args.slice(1).some((x) => !/^\d+$/.test(x) || BigInt(x) <= 0n))
    throw Error("Invalid fees");
  const c = compile()["JoshiChronosVault.sol"].JoshiChronosVault;
  if (!matchesRuntime("0x" + c.evm.deployedBytecode.object))
    throw Error("Rebuild runtime manifest first");
  const vault = await new ContractFactory(
    c.abi,
    c.evm.bytecode.object,
    new Wallet(DEPLOYER_PRIVATE_KEY, provider),
  ).deploy(...args);
  console.log(
    JSON.stringify({
      chainId: String(chainId),
      address: await vault.getAddress(),
      transaction: vault.deploymentTransaction().hash,
      args,
    }),
  );
  await vault.waitForDeployment();
  if (
    !matchesRuntime(await provider.getCode(await vault.getAddress())) ||
    (await vault.feeRecipient()) !== args[0] ||
    (await vault.creationFee()) !== BigInt(args[1]) ||
    (await vault.nftInheritanceFee()) !== BigInt(args[2])
  )
    throw Error("Deployment mismatch");
  console.log(
    "Runtime and fees checked. Verify source separately on the explorer.",
  );
}
main().catch((e) => {
  console.error(e.shortMessage || e.message);
  process.exitCode = 1;
});
