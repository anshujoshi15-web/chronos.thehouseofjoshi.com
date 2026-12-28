const { test } = require("node:test");
const assert = require("node:assert/strict");
const ganache = require("ganache");
const {
  BrowserProvider,
  ContractFactory,
  AbiCoder,
  parseEther,
} = require("ethers");
const { compile } = require("../scripts/compile.cjs");
const mock = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import '@openzeppelin/contracts/token/ERC20/ERC20.sol';
import '@openzeppelin/contracts/token/ERC721/ERC721.sol';
contract Token is ERC20 {constructor() ERC20('Test','TST'){_mint(msg.sender,100000 ether);}}
contract FeeToken is ERC20 {constructor() ERC20('Fee','FEE'){_mint(msg.sender,100000 ether);}function _update(address f,address t,uint256 a) internal override {if(f!=address(0)&&t!=address(0)){uint256 fee=a/100;super._update(f,address(0),fee);super._update(f,t,a-fee);}else super._update(f,t,a);}}
contract NFT is ERC721 {constructor() ERC721('Test NFT','TNFT'){_mint(msg.sender,1);_mint(msg.sender,2);}}
contract Rejector {receive() external payable {revert('Rejected');}}
import '@openzeppelin/contracts/token/ERC1155/ERC1155.sol';
contract Multi is ERC1155 {constructor() ERC1155(""){_mint(msg.sender,1,100,"");_mint(msg.sender,2,50,"");}}
contract Reenter {address vault; bool public blocked;function withdraw(address v) external {vault=v;(bool ok,)=v.call(abi.encodeWithSignature("withdrawNative(uint256,uint256,address)",1,100,address(this)));require(ok);}receive() external payable {(bool ok,)=vault.call(abi.encodeWithSignature("withdrawNative(uint256,uint256,address)",1,100,address(this)));blocked=!ok;}}
contract Force {constructor(address payable v) payable {selfdestruct(v);}}
`;
const { Wallet, ZeroAddress: Z, keccak256 } = require("ethers");
const { before, after, beforeEach } = require("node:test");
const { matchesRuntime } = require("../lib/verify.cjs");
const fee = 10n ** 15n,
  D = 86400,
  T = 30 * D,
  G = 7 * D,
  eth = parseEther;
const rpc = ganache.provider({
  logging: { quiet: true },
  chain: { hardfork: "shanghai" },
  miner: { timestampIncrement: 1 },
});
const p = new BrowserProvider(rpc, undefined, { cacheTimeout: -1 });
p.pollingInterval = 15;
// Ganache estimates at the previous timestamp. A new block can turn an unchanged heartbeat slot into a storage write.
const estimate = p.estimateGas.bind(p);
p.estimateGas = async (request) => (await estimate(request)) + 50000n;
let compiled, a, b, c, d, h, v, t, f, n, m, snap, list;
async function deploy(name, ...args) {
  const data =
    compiled[
      name === "JoshiChronosVault" ? "JoshiChronosVault.sol" : "Mocks.sol"
    ][name];
  const x = await new ContractFactory(
    data.abi,
    data.evm.bytecode.object,
    a,
  ).deploy(...args);
  await x.waitForDeployment();
  return x;
}
const tx = async (promise) => (await promise).wait();
const jump = async (seconds) => {
  await rpc.request({ method: "evm_increaseTime", params: [seconds] });
  await rpc.request({ method: "evm_mine", params: [] });
};
const bal = (x) => p.getBalance(x.address);
const split = () => [
  [b.address, d.address, 6000, false],
  [c.address, Z, 4000, false],
];
const create = (amount = 0n, people = list) =>
  tx(v.createVault(people, T, G, { value: fee + amount }));
async function pending() {
  await jump(T + 1);
  return tx(v.connect(c).initiateClaim(1));
}
async function finish() {
  await pending();
  await jump(G + 1);
  return tx(v.finalizeClaim(1));
}
const withdraw = (amount, person = b) =>
  tx(v.connect(person).withdrawNative(1, amount, person.address));
async function token(x = t) {
  await tx(x.approve(v.target, 1000));
  await tx(v.depositToken(1, x.target, 1000));
}
async function nft() {
  await tx(n.approve(v.target, 1));
  await tx(v.depositNFT(1, n.target, 1, 0));
}
async function multi() {
  await tx(m.setApprovalForAll(v.target, true));
  await tx(v.depositERC1155(1, m.target, 1, 100));
}
before(async () => {
  compiled = compile({ "Mocks.sol": { content: mock } });
  [a, b, c, d, h] = await Promise.all(
    [0, 1, 2, 3, 4].map((i) => p.getSigner(i)),
  );
  list = [[b.address, d.address, 10000, true]];
  v = await deploy("JoshiChronosVault", h.address, fee, fee);
  t = await deploy("Token");
  f = await deploy("FeeToken");
  n = await deploy("NFT");
  m = await deploy("Multi");
});
beforeEach(async () => {
  if (snap) await rpc.request({ method: "evm_revert", params: [snap] });
  snap = await rpc.request({ method: "evm_snapshot", params: [] });
});
after(() => rpc.disconnect());
test("creation fee and initial balance", async () => {
  const old = await bal(h);
  await create(60n);
  assert.equal((await bal(h)) - old, fee);
  assert.equal((await v.vaults(1)).nativeBalance, 60n);
  assert.equal((await v.getBeneficiaries(1))[0].accepted, false);
});
test("short timeout", () =>
  assert.rejects(v.createVault(list, T - 1, G, { value: fee })));
test("bad shares", () =>
  assert.rejects(
    v.createVault([[b.address, Z, 10, false]], T, G, { value: fee }),
  ));
test("insufficient fee", () =>
  assert.rejects(v.createVault(list, T, G, { value: fee - 1n })));
test("multiple vaults", async () => {
  await create();
  await create();
  assert.deepEqual([...(await v.getOwnerVaults(a.address))], [1n, 2n]);
});
test("heartbeat resets clock", async () => {
  await create();
  await jump(T + 1);
  assert(await v.isExpired(1));
  await tx(v.checkIn(1));
  assert.equal(await v.isExpired(1), false);
});
test("delegate cannot withdraw", async () => {
  await create(100n);
  await tx(v.setHeartbeatDelegate(1, c.address, true));
  await tx(v.connect(c).checkIn(1));
  await assert.rejects(withdraw(10, c));
});
test("signed check-in and replay rejection", async () => {
  await create();
  const deadline = BigInt((await p.getBlock("latest")).timestamp + 3600);
  const signer = new Wallet(
    rpc.getInitialAccounts()[a.address.toLowerCase()].secretKey,
  );
  const sig = await signer.signTypedData(
    {
      name: "JoshiChronosVault",
      version: "1",
      chainId: 1337,
      verifyingContract: v.target,
    },
    {
      CheckIn: ["vaultId", "owner", "nonce", "deadline"].map((name) => ({
        name,
        type: name === "owner" ? "address" : "uint256",
      })),
    },
    { vaultId: 1, owner: a.address, nonce: 0, deadline },
  );
  await tx(v.connect(c).checkInWithSignature(1, deadline, sig));
  await assert.rejects(v.checkInWithSignature.staticCall(1, deadline, sig));
});
test("deposit resets clock", async () => {
  await create();
  await jump(T + 1);
  await tx(v.depositNative(1, { value: 1 }));
  assert.equal(await v.isExpired(1), false);
});
test("config delay", async () => {
  await create();
  await tx(v.updateConfig(1, T * 2, G));
  assert.equal((await v.vaults(1)).timeout, BigInt(T * 2));
  await tx(v.updateConfig(1, T, G));
  await assert.rejects(v.executeConfig.staticCall(1));
  await jump(G);
  await tx(v.executeConfig(1));
  assert.equal((await v.vaults(1)).timeout, BigInt(T));
});
test("beneficiary delay", async () => {
  await create();
  await tx(v.proposeBeneficiaries(1, split()));
  await assert.rejects(v.executeBeneficiaries.staticCall(1));
  await jump(G);
  await tx(v.executeBeneficiaries(1));
  assert.equal((await v.getBeneficiaries(1)).length, 2);
});
test("accept and rotate", async () => {
  await create();
  await tx(v.connect(b).acceptBeneficiary(1, 0));
  assert((await v.getBeneficiaries(1))[0].accepted);
  await tx(v.connect(b).rotateBeneficiary(1, 0, c.address));
  assert.equal((await v.getBeneficiaries(1))[0].accepted, false);
});
test("free owner withdrawals", async () => {
  await create();
  const old = await bal(h);
  await tx(v.depositNative(1, { value: 60 }));
  await withdraw(60, a);
  assert.equal(await bal(h), old);
});
test("token deposit and withdrawal", async () => {
  await create();
  await token();
  await tx(v.withdrawToken(1, t.target, 1000, b.address));
  assert.equal(await t.balanceOf(b.address), 1000n);
  assert.equal(await v.tokenCount(1), 0n);
});
test("taxed token", async () => {
  await create();
  await token(f);
  assert.equal(await v.tokenBalances(1, f.target), 990n);
});
test("NFT owner withdrawal", async () => {
  await create();
  await nft();
  await tx(v.withdrawNFT(1, n.target, 1, a.address, false));
  assert.equal(await n.ownerOf(1), a.address);
});
test("unsolicited safe NFT rejected", () =>
  assert.rejects(
    n["safeTransferFrom(address,address,uint256)"](a.address, v.target, 1),
  ));
test("1155 deposit and withdrawal", async () => {
  await create();
  await multi();
  await tx(v.withdrawERC1155(1, m.target, 1, 100, a.address, false));
  assert.equal(await m.balanceOf(a.address, 1), 100n);
});
test("outsider deposit rejected", async () => {
  await create();
  await assert.rejects(v.connect(c).depositNative(1, { value: 1 }));
});
test("cancel in grace", async () => {
  await create();
  await pending();
  await tx(v.checkIn(1));
  assert.equal((await v.vaults(1)).state, 0n);
});
test("early finalization rejected", async () => {
  await create();
  await pending();
  await assert.rejects(v.finalizeClaim(1));
});
test("keeper processes both phases", async () => {
  await create();
  const data = AbiCoder.defaultAbiCoder().encode(["uint256"], [1]);
  for (const delay of [T, G]) {
    await jump(delay + 1);
    assert((await v.checkUpkeep(data))[0]);
    await tx(v.performUpkeep(data, { gasLimit: 300000 }));
  }
  assert.equal((await v.vaults(1)).state, 2n);
});
for (const amount of ["1", "10", "100"])
  test("inheritance fee " + amount + " ETH", async () => {
    const value = eth(amount);
    await create(value);
    await finish();
    const old = await bal(h);
    await withdraw(value);
    assert.equal((await bal(h)) - old, value / 200n);
  });
test("dust and rounding", async () => {
  await create(202n);
  await finish();
  await assert.rejects(withdraw(1));
  const old = await bal(h);
  await withdraw(201);
  assert.equal((await bal(h)) - old, 2n);
});
test("token inheritance fee", async () => {
  await create();
  await token();
  await finish();
  await tx(v.connect(b).withdrawToken(1, t.target, 1000, b.address));
  assert.equal(await t.balanceOf(h.address), 5n);
});
test("split with remainder", async () => {
  await create(1001n, split());
  await finish();
  await assert.rejects(withdraw(602));
  await withdraw(601);
  await withdraw(400, c);
  assert.equal(await v.totalNativeLiabilities(), 0n);
});
test("owner cannot withdraw after claim", async () => {
  await create(100n);
  await finish();
  await assert.rejects(withdraw(100, a));
});
test("backup after delay", async () => {
  await create(100n);
  await finish();
  await assert.rejects(
    v.connect(d).withdrawNative.staticCall(1, 100, d.address),
  );
  await jump(365 * D + 1);
  await withdraw(100, d);
  await assert.rejects(withdraw(100));
});
for (const pay of [false, true])
  test("NFT fee from " + (pay ? "share" : "wallet"), async () => {
    await create(fee);
    await nft();
    await finish();
    const old = await bal(h);
    await tx(
      v
        .connect(b)
        .withdrawNFT(1, n.target, 1, b.address, pay, { value: pay ? 0n : fee }),
    );
    assert.equal((await bal(h)) - old, fee);
    assert.equal(await v.nativeEntitlementRemaining(1, 0), pay ? 0n : fee);
  });
test("unfunded NFT fee rejected", async () => {
  await create();
  await nft();
  await finish();
  await assert.rejects(
    v.connect(b).withdrawNFT(1, n.target, 1, b.address, false),
  );
});
test("1155 split and fee", async () => {
  await create(0n, split());
  await multi();
  await finish();
  const old = await bal(h);
  await tx(
    v
      .connect(b)
      .withdrawERC1155(1, m.target, 1, 60, b.address, false, { value: fee }),
  );
  assert.equal(await m.balanceOf(b.address, 1), 60n);
  assert.equal((await bal(h)) - old, fee);
});
test("beneficiary reentry blocked", async () => {
  const x = await deploy("Reenter");
  await create(1000n, [[x.target, Z, 10000, false]]);
  await finish();
  await tx(x.withdraw(v.target));
  assert(await x.blocked());
  assert.equal(await v.totalNativeLiabilities(), 900n);
});
test("rejecting fee wallet accrues", async () => {
  const r = await deploy("Rejector"),
    x = await deploy("JoshiChronosVault", r.target, fee, fee);
  await tx(x.createVault(list, T, G, { value: fee }));
  assert.equal(await x.accruedFees(), fee);
});
test("forced surplus leaves liabilities", async () => {
  await create(100n);
  await deploy("Force", v.target, { value: 50 });
  await tx(v.burnNativeSurplus());
  assert.equal(await p.getBalance(v.target), 100n);
});
test("close empty", async () => {
  await create();
  await tx(v.closeVault(1));
  assert.equal((await v.vaults(1)).state, 3n);
});
test("cannot close funded", async () => {
  await create(1n);
  await assert.rejects(v.closeVault(1));
});
test("256 varied inheritance withdrawals", async () => {
  await create(eth("1"));
  await finish();
  let expected = 0n;
  const old = await bal(h);
  for (let i = 0; i < 256; i++) {
    const amount = 2n + BigInt(require("crypto").randomInt(100000000));
    expected += (amount + 199n) / 200n;
    await tx(
      v.connect(b).withdrawNative(1, amount, b.address, { gasLimit: 250000 }),
    );
  }
  assert.equal((await bal(h)) - old, expected);
});
test("gas report", async () => {
  const receipts = [
    await create(100n),
    await tx(v.checkIn(1)),
    await pending(),
    await txAfterGrace(),
    await withdraw(100),
  ];
  async function txAfterGrace() {
    await jump(G + 1);
    return tx(v.finalizeClaim(1));
  }
  console.log(
    "Create, heartbeat, initiate, finalize, withdraw",
    receipts.map((r) => r.gasUsed),
  );
});
test("runtime and constructor values", async () => {
  const code = await p.getCode(v.target);
  assert(matchesRuntime(code));
  assert(!matchesRuntime("0x00" + code.slice(4)));
  assert.equal(await v.feeRecipient(), h.address);
  assert.equal(await v.creationFee(), fee);
  assert.equal(await v.nftInheritanceFee(), fee);
});
test("ERC1155 batch and inventory pages", async () => {
  await create();
  await tx(m.setApprovalForAll(v.target, true));
  await tx(v.depositERC1155Batch(1, m.target, [1, 2], [60, 40]));
  assert.equal(await v.erc1155Count(1), 2n);
  assert.equal((await v.getERC1155s(1, 1, 1))[0].tokenId, 2n);
  assert.equal(await v.erc1155Balances(1, m.target, 2), 40n);
});
test("owner can cancel pending changes", async () => {
  await create();
  await tx(v.updateConfig(1, T * 2, G));
  await tx(v.updateConfig(1, T, G));
  await tx(v.cancelPendingConfig(1));
  await tx(v.proposeBeneficiaries(1, split()));
  await tx(v.cancelPendingBeneficiaries(1));
  assert.equal((await v.pendingConfig(1)).exists, false);
  assert.equal((await v.getPendingBeneficiaries(1)).length, 0);
});
test("owner isolation and failed native delivery rollback", async () => {
  const r = await deploy("Rejector");
  await create(500n);
  await create(300n);
  await assert.rejects(v.withdrawNative(1, 100, r.target));
  await withdraw(100, a);
  assert.equal((await v.vaults(1)).nativeBalance, 400n);
  assert.equal((await v.vaults(2)).nativeBalance, 300n);
});
