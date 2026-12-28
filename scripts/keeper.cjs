const { JsonRpcProvider, Wallet, Contract, AbiCoder } = require("ethers");
(async () => {
  for (const k of [
    "RPC_URL",
    "KEEPER_PRIVATE_KEY",
    "VAULT_ADDRESS",
    "VAULT_IDS",
    "EXPECTED_CHAIN_ID",
  ])
    if (!process.env[k]) throw Error("Missing " + k);
  const p = new JsonRpcProvider(process.env.RPC_URL);
  if ((await p.getNetwork()).chainId !== BigInt(process.env.EXPECTED_CHAIN_ID))
    throw Error("Wrong chain");
  const c = new Contract(
    process.env.VAULT_ADDRESS,
    require("../lib/abi.json"),
    new Wallet(process.env.KEEPER_PRIVATE_KEY, p),
  );
  if (
    !require("../lib/verify.cjs").matchesRuntime(
      await p.getCode(process.env.VAULT_ADDRESS),
    ) ||
    (await c.feeRecipient()) !== require("../lib/house.json").recipient
  )
    throw Error("Vault mismatch");
  let failed = false;
  for (const id of process.env.VAULT_IDS.split(",")) {
    try {
      const data = AbiCoder.defaultAbiCoder().encode(["uint256"], [id.trim()]);
      const [due] = await c.checkUpkeep(data);
      if (due) {
        const tx = await c.performUpkeep(data);
        await tx.wait();
        console.log("Upkeep confirmed", id, tx.hash);
      }
    } catch (e) {
      failed = true;
      console.error(id, e.shortMessage || e.message);
    }
  }
  if (failed) process.exitCode = 1;
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
