"use client";
import Dial from "./Dial";
import { useEffect, useState } from "react";
import {
  useAccount,
  useConnect,
  useDisconnect,
  useWriteContract,
  useSignTypedData,
  useSwitchChain,
} from "wagmi";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import {
  type Abi,
  type Address,
  parseUnits,
  formatEther,
  formatUnits,
  erc20Abi,
  erc721Abi,
  erc1155Abi,
  zeroAddress,
  parseEventLogs,
} from "viem";
import {
  abi,
  addr,
  states,
  time,
  useDeployment,
  useVault,
  useIds,
  type Deployment,
} from "./protocol";
import Packet from "./Packet";

const short = (s: string) => s.slice(0, 6) + "…" + s.slice(-4);
const blank = { account: "", backup: "", percent: "" };
const integer = (s: string) => {
  if (!/^\d+$/.test(s)) throw Error("Enter a whole number.");
  return BigInt(s);
};
function units(s: string, decimals = 18) {
  if (!/^\d+(\.\d+)?$/.test(s) || (s.split(".")[1]?.length || 0) > decimals)
    throw Error("Check the amount and decimal places.");
  return parseUnits(s, decimals);
}

export default function Dashboard() {
  const d = useDeployment();
  const { address, isConnected, chain } = useAccount();
  const { connect, connectors, error: connectError } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, error: switchError } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();
  const { signTypedDataAsync } = useSignTypedData();
  const cache = useQueryClient();
  const [number, setNumber] = useState(""),
    [days, setDays] = useState("365"),
    [grace, setGrace] = useState("30"),
    [initial, setInitial] = useState("0");
  const [rows, setRows] = useState([{ ...blank, percent: "100" }]);
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [delegate, setDelegate] = useState(""),
    [signed, setSigned] = useState(""),
    [replacement, setReplacement] = useState("");
  const [asset, setAsset] = useState("Native"),
    [token, setToken] = useState(""),
    [tokenId, setTokenId] = useState(""),
    [amount, setAmount] = useState(""),
    [index, setIndex] = useState("0"),
    [recipient, setRecipient] = useState(""),
    [share, setShare] = useState(false);
  const [ack, setAck] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setNumber(params.get("vault") || "");
  }, []);
  const id = /^[1-9]\d{0,76}$/.test(number) ? BigInt(number) : 0n;
  const mine = useIds(d, address || "");
  const vault = useVault(d, id);
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  const v = d.fees && vault.isSuccess ? vault.data : undefined;
  const seconds = v && now ? Math.max(0, Number(v.expiry) - now) : 0;
  const countdown =
    Math.floor(seconds / 86400) +
    "d " +
    new Date((seconds % 86400) * 1000).toISOString().slice(11, 19);
  const matches = (s: string) =>
    !!address && address.toLowerCase() === s.toLowerCase();
  const owner = !!v && matches(v.owner),
    active = !!v && v.state < 2,
    claimed = v?.state === 2;
  const ready =
    !!address && isConnected && chain?.id === d.network && !!d.fees && !busy;
  const periods = () => [integer(days) * 86400n, integer(grace) * 86400n];
  function people() {
    const seen = new Set([address?.toLowerCase()]);
    const list = rows.map((row) => {
      const account = addr(row.account),
        backup = row.backup ? addr(row.backup) : zeroAddress;
      for (const a of [account, backup])
        if (a !== zeroAddress) {
          if (seen.has(a.toLowerCase()))
            throw Error("Use distinct owners, beneficiaries and backups.");
          seen.add(a.toLowerCase());
        }
      const shareBps = Number(units(row.percent, 2));
      if (!shareBps) throw Error("Each share must be positive.");
      return { account, backup, shareBps, accepted: false };
    });
    if (list.reduce((n, b) => n + b.shareBps, 0) !== 10000)
      throw Error("Shares must total 100%.");
    return list;
  }
  async function run(action: () => Promise<unknown>) {
    setMessage("");
    setBusy(true);
    try {
      if (!ready) throw Error("Connect the correct wallet and deployment.");
      await action();
    } catch (e) {
      const err = e as Error & { shortMessage?: string };
      setMessage(err.shortMessage || err.message);
    } finally {
      setBusy(false);
    }
  }
  async function send(
    functionName: string,
    args: unknown[],
    value = 0n,
    target: Address = d.target,
    contractAbi: Abi = abi,
  ) {
    const req = {
      address: target,
      abi: contractAbi,
      functionName,
      args,
      account: address!,
      value,
      chainId: d.network,
    };
    await d.client.simulateContract(req);
    const gas = await d.client.estimateContractGas(req);
    const hash = await writeContractAsync({
      ...req,
      gas: gas + gas / 5n + 10000n,
    });
    setMessage("Waiting for confirmation · " + hash);
    const receipt = await d.client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success")
      throw Error("Transaction reverted · " + hash);
    if (functionName === "createVault") {
      const log = parseEventLogs({
        abi,
        eventName: "VaultCreated",
        logs: receipt.logs.filter(
          (l) => l.address.toLowerCase() === d.target.toLowerCase(),
        ),
      })[0];
      if (log)
        setNumber(String((log.args as unknown as { vaultId: bigint }).vaultId));
      setInitial("0");
      setSigned("");
      setRecipient("");
      setIndex("0");
    }
    setMessage("Confirmed · " + hash);
    await cache.invalidateQueries();
  }
  function action(
    label: string,
    fn: string,
    args: () => unknown[] = () => [id],
    enabled = true,
    value: () => bigint = () => 0n,
  ) {
    return (
      <button
        className="secondary"
        disabled={!ready || !enabled}
        onClick={() => run(() => send(fn, args(), value()))}
      >
        {label}
      </button>
    );
  }
  function field(
    label: string,
    val: string,
    set: (s: string) => void,
    key?: string,
  ) {
    return (
      <label>
        {label}
        <input
          disabled={busy}
          className="mt-1"
          id={key}
          value={val}
          onChange={(e) => set(e.target.value.trim())}
        />
      </label>
    );
  }
  async function transfer(deposit: boolean) {
    const dest = deposit ? zeroAddress : addr(recipient);
    if (asset === "Native")
      return deposit
        ? send("depositNative", [id], units(amount))
        : send("withdrawNative", [id, units(amount), dest]);
    const t = addr(token);
    if (asset === "ERC-20") {
      const decimals = await d.client.readContract({
        address: t,
        abi: erc20Abi,
        functionName: "decimals",
      });
      const qty = units(amount, decimals);
      if (!qty) throw Error("Enter a positive amount.");
      if (!deposit) return send("withdrawToken", [id, t, qty, dest]);
      const allowed = await d.client.readContract({
        address: t,
        abi: erc20Abi,
        functionName: "allowance",
        args: [address!, d.target],
      });
      if (allowed < qty) {
        if (allowed) await send("approve", [d.target, 0n], 0n, t, erc20Abi);
        await send("approve", [d.target, qty], 0n, t, erc20Abi);
      }
      return send("depositToken", [id, t, qty]);
    }
    const item = integer(tokenId),
      fee = claimed && !share ? d.fees!.nft : 0n;
    if (asset === "ERC-721") {
      if (!deposit) return send("withdrawNFT", [id, t, item, dest, share], fee);
      const slot = integer(index);
      if (!v || slot >= v.people.length)
        throw Error("Choose an existing beneficiary index.");
      await send("approve", [d.target, item], 0n, t, erc721Abi);
      return send("depositNFT", [id, t, item, slot]);
    }
    const qty = integer(amount);
    if (!deposit)
      return send("withdrawERC1155", [id, t, item, qty, dest, share], fee);
    if (
      !(await d.client.readContract({
        address: t,
        abi: erc1155Abi,
        functionName: "isApprovedForAll",
        args: [address!, d.target],
      }))
    ) {
      if (!ack) throw Error("Approval for the entire collection is required.");
      await send("setApprovalForAll", [d.target, true], 0n, t, erc1155Abi);
    }
    return send("depositERC1155", [id, t, item, qty]);
  }
  return (
    <main className="max-w-7xl mx-auto px-5 md:px-10 py-7">
      <header className="flex flex-wrap gap-5 items-center justify-between border-b border-slate-800 pb-6">
        <div className="flex items-center gap-3">
          <img src="/hoj-chronos.png" width="54" height="54" alt="" />
          <div>
            <div className="eyebrow">The House of Joshi</div>
            <div className="brand">
              CHRONOS <span className="gold font-normal">PROTOCOL</span>
            </div>
          </div>
        </div>
        <div className="flex gap-3 items-center">
          <span className="text-xs text-slate-400">
            {chain?.name || "Wallet offline"}
          </span>
          <button
            className="secondary"
            onClick={() =>
              isConnected ? disconnect() : connect({ connector: connectors[0] })
            }
          >
            {isConnected ? short(address!) + " · Disconnect" : "Connect wallet"}
          </button>
        </div>
      </header>
      <section className="hero">
        <div>
          <p className="eyebrow">Sovereign continuity</p>
          <h1>
            Your legacy.
            <br />
            <em>On your terms.</em>
          </h1>
          <p className="muted">
            Protect your digital assets with a heartbeat and a beneficiary you
            trust.
          </p>
        </div>
        <Dial />
      </section>
      <div className="summary grid md:grid-cols-3">
        <div className="panel">
          <p className="eyebrow">{d.chain.name} deployment</p>
          <a className="gold block mt-4" href="/admin/">
            {d.status} ↗
          </a>
          <p className="muted mt-2">
            {d.prices || "Select a verified test contract in the console."}
          </p>
        </div>
        <div className="panel">
          <p className="eyebrow">Vault balance</p>
          <p className="mt-4">
            {v ? formatEther(v.balance) + " " + d.unit : "—"}
          </p>
          <p className="muted mt-2">
            {v ? "Owner " + short(v.owner) : "Select a vault below"}
          </p>
        </div>
        <div className="panel">
          <p className="eyebrow">Lifecycle</p>
          <p className="mt-4">{v ? states[v.state] : "No vault selected"}</p>
          <p className="muted mt-2">
            {v && active
              ? (v.state === 1 ? "Grace ends " : "Check in by ") +
                time(v.expiry) +
                " · " +
                countdown
              : "Public on-chain records"}
          </p>
        </div>
      </div>
      <p className="muted my-4">
        Unaudited · Test assets only. Your beneficiaries, balances and timing
        are public. Chronos is not a will or trust.{" "}
        <a className="gold" href="/fees/">
          Fees and examples →
        </a>
      </p>
      {isConnected && chain?.id !== d.network && (
        <button
          className="action mb-4"
          onClick={() => switchChain({ chainId: d.network })}
        >
          Switch to {d.chain.name}
        </button>
      )}
      {(message || busy || switchError || connectError) && (
        <div role="status" className="panel sticky top-2 z-10 mb-4">
          {busy && <span className="waiting">Wallet or network pending… </span>}
          {message || switchError?.message || connectError?.message}
        </div>
      )}
      <div className="grid lg:grid-cols-2 gap-5 items-start">
        <div className="space-y-5">
          <section className="panel stack">
            <p className="eyebrow">01 / Vault directory</p>
            <h2>Open a vault</h2>
            {field(
              "Vault ID",
              number,
              (s) => {
                if (busy) return;
                setNumber(s);
                setSigned("");
                setRecipient("");
                setIndex("0");
              },
              "owner",
            )}
            {mine.data?.map((x) => (
              <button
                key={String(x)}
                disabled={busy}
                className="secondary"
                onClick={() => {
                  setNumber(String(x));
                  setSigned("");
                  setRecipient("");
                  setIndex("0");
                }}
              >
                My vault #{String(x)}
              </button>
            ))}
            <p className="muted">
              {mine.isError
                ? "Unable to load your vault list."
                : number && !id
                  ? "Enter a positive vault ID."
                  : vault.isError
                    ? vault.error.message
                    : !v
                      ? "Enter the ID from your heir packet or select a vault above."
                      : ""}
            </p>
            {v && (
              <>
                <p className="muted">
                  Vault #{String(id)} · Owner {v.owner}
                  <br />
                  Last check-in {time(v.last)}
                  <br />
                  {String(v.timeout / 86400n)} days + {String(v.grace / 86400n)}{" "}
                  days of grace
                </p>
                {active &&
                  action(
                    v.state === 1
                      ? "Check in & cancel claim"
                      : "Send heartbeat",
                    "checkIn",
                  )}
                {active &&
                  action(
                    v.state === 1
                      ? "Finalize inheritance permanently"
                      : "Start grace period",
                    v.state === 1 ? "finalizeClaim" : "initiateClaim",
                    () => [id],
                    v.now > v.expiry,
                  )}
                {claimed && (
                  <p>
                    Backups can access remaining shares after{" "}
                    {time(v.final + 365n * 86400n)}.
                  </p>
                )}
                <h2>Beneficiaries</h2>
                {v.people.map((b, i) => (
                  <div className="record" key={b.account}>
                    <p>
                      #{i} · {b.shareBps / 100}% ·{" "}
                      <span className="gold">
                        {b.accepted ? "Accepted" : "Unconfirmed address"}
                      </span>
                    </p>
                    <code>{b.account}</code>
                    {b.backup !== zeroAddress && <p>Backup · {b.backup}</p>}
                    {claimed && (
                      <p>
                        {formatEther(v.remaining[i])} {d.unit} remaining
                      </p>
                    )}
                    {matches(b.account) &&
                      !b.accepted &&
                      action("Accept designation", "acceptBeneficiary", () => [
                        id,
                        BigInt(i),
                      ])}
                    {(matches(b.account) || matches(b.backup)) && (
                      <details>
                        <summary>Rotate my address</summary>
                        {field(
                          "Replacement wallet",
                          replacement,
                          setReplacement,
                        )}
                        {action(
                          "Replace my address",
                          matches(b.account)
                            ? "rotateBeneficiary"
                            : "rotateBackup",
                          () => [id, BigInt(i), addr(replacement)],
                        )}
                      </details>
                    )}
                  </div>
                ))}
                {v.people.some((b) => !b.accepted) && (
                  <p role="alert" className="gold">
                    Confirm unaccepted addresses with your family. Acceptance
                    does not gate withdrawal rights.
                  </p>
                )}
                <Packet id={id} d={d} vault={v} />
              </>
            )}
          </section>
          {v && active && (
            <section className="panel stack">
              <h2>Heartbeat options</h2>
              {owner && (
                <>
                  {field("Delegate wallet", delegate, setDelegate)}
                  {action("Enable delegate", "setHeartbeatDelegate", () => [
                    id,
                    addr(delegate),
                    true,
                  ])}
                  {action("Revoke delegate", "setHeartbeatDelegate", () => [
                    id,
                    addr(delegate),
                    false,
                  ])}
                  <p className="muted">
                    A delegate can keep resetting this timer. A relayed
                    signature is valid for one hour and requires a separate
                    submission.
                  </p>
                  <button
                    className="secondary"
                    disabled={!ready}
                    onClick={() =>
                      run(async () => {
                        const deadline = BigInt(
                          Math.floor(Date.now() / 1000) + 3600,
                        );
                        const signature = await signTypedDataAsync({
                          account: address!,
                          domain: {
                            name: "JoshiChronosVault",
                            version: "1",
                            chainId: d.network,
                            verifyingContract: d.target,
                          },
                          types: {
                            CheckIn: [
                              { name: "vaultId", type: "uint256" },
                              { name: "owner", type: "address" },
                              { name: "nonce", type: "uint256" },
                              { name: "deadline", type: "uint256" },
                            ],
                          },
                          primaryType: "CheckIn",
                          message: {
                            vaultId: id,
                            owner: v.owner,
                            nonce: v.nonce,
                            deadline,
                          },
                        });
                        setSigned(
                          JSON.stringify({
                            deadline: String(deadline),
                            signature,
                          }),
                        );
                      })
                    }
                  >
                    Sign heartbeat
                  </button>
                </>
              )}
              {field(
                "Relay packet · copy or paste signed JSON",
                signed,
                setSigned,
              )}
              {action("Submit signed heartbeat", "checkInWithSignature", () => {
                const s = JSON.parse(signed);
                return [id, integer(s.deadline), s.signature];
              })}
            </section>
          )}
          <section className="panel stack">
            <p className="eyebrow">02 / Custody</p>
            <h2>Assets & withdrawals</h2>
            {v && <Inventory key={number + d.target} d={d} id={id} />}
            <label>
              Asset type
              <select
                disabled={busy}
                value={asset}
                onChange={(e) => {
                  setAsset(e.target.value);
                  setAck(false);
                  setAmount("");
                  setToken("");
                }}
              >
                {["Native", "ERC-20", "ERC-721", "ERC-1155"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            {asset !== "Native" &&
              field("Asset contract", token, (s) => {
                setToken(s);
                setAck(false);
              })}
            {asset !== "ERC-721" && field("Gross amount", amount, setAmount)}
            {["ERC-721", "ERC-1155"].includes(asset) && (
              <>
                {field("Token ID", tokenId, setTokenId)}
                {claimed && (
                  <label>
                    <input
                      type="checkbox"
                      checked={share}
                      onChange={(e) => setShare(e.target.checked)}
                    />{" "}
                    Pay the fixed fee from my vault share instead of my wallet
                  </label>
                )}
              </>
            )}
            {asset === "ERC-721" &&
              owner &&
              field("Beneficiary index (starts at 0)", index, setIndex)}
            {asset === "ERC-1155" && owner && (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={ack}
                    onChange={(e) => setAck(e.target.checked)}
                  />{" "}
                  I understand approval covers this entire collection and
                  remains until revoked.
                </label>
                <button
                  className="secondary"
                  disabled={!ready}
                  onClick={() =>
                    run(() =>
                      send(
                        "setApprovalForAll",
                        [d.target, false],
                        0n,
                        addr(token),
                        erc1155Abi,
                      ),
                    )
                  }
                >
                  Revoke collection approval
                </button>
              </>
            )}
            <button
              className="secondary"
              disabled={!ready || !owner || !active}
              onClick={() => run(() => transfer(true))}
            >
              {asset === "Native" ? "Deposit" : "Approve & deposit"}
            </button>
            {field("Withdrawal recipient", recipient, setRecipient)}
            <p className="muted">
              {claimed
                ? "Inheritance fee · 0.5% rounded up for native and ERC-20. " +
                  d.prices
                : "Owner withdrawals have no House fee."}
            </p>
            <button
              className="secondary"
              disabled={!ready || !(claimed || (owner && active))}
              onClick={() => run(() => transfer(false))}
            >
              Withdraw {asset}
            </button>
          </section>
        </div>
        <section className="panel stack">
          <p className="eyebrow">03 / Estate plan</p>
          <h2>Create a new vault</h2>
          <p className="muted">
            Up to 10 shares totaling 100%. Each backup can withdraw the
            remaining share after 365 days from finalization. Rounding
            remainders go to the first beneficiary.
          </p>
          {rows.map((row, i) => (
            <div key={i} className="record">
              <p className="eyebrow">Share #{i}</p>
              {(["account", "backup", "percent"] as const).map((k) => (
                <div key={k}>
                  {field(
                    {
                      account: "Beneficiary address",
                      backup: "Optional backup address",
                      percent: "Share (%)",
                    }[k],
                    row[k],
                    (s) =>
                      setRows(
                        rows.map((r, j) => (j === i ? { ...r, [k]: s } : r)),
                      ),
                    i === 0 ? k : undefined,
                  )}
                </div>
              ))}
              {rows.length > 1 && (
                <button
                  className="secondary"
                  onClick={() => setRows(rows.filter((_, j) => j !== i))}
                >
                  Remove share
                </button>
              )}
            </div>
          ))}
          <button
            className="secondary"
            disabled={rows.length >= 10}
            onClick={() => setRows([...rows, blank])}
          >
            + Add beneficiary
          </button>
          {field("Timeout · 30–36,500 days", days, setDays)}
          {field("Grace · 7–180 days", grace, setGrace)}
          {field(
            "Initial deposit excluding creation fee (" + d.unit + ")",
            initial,
            setInitial,
          )}
          <p className="muted">
            The vault contract is {d.target}. Check the address, network and
            immutable fees before signing. Never send assets directly.
          </p>
          <p className="gold">
            {d.prices || "Verify the deployment to see its fixed fees."}
          </p>
          <button
            className="action"
            disabled={!ready}
            onClick={() =>
              run(() =>
                send(
                  "createVault",
                  [people(), ...periods()],
                  d.fees!.creation + units(initial),
                ),
              )
            }
          >
            Create vault & pay fee
          </button>
          {owner && active && v && (
            <>
              <h2>Manage vault #{number}</h2>
              <p className="muted">
                The following actions use the shares or days above. Decreases
                and share replacements wait seven days. NFT assignments follow
                share indices. Withdraw NFTs before changing shares.
              </p>
              {action("Update timing", "updateConfig", () => [
                id,
                ...periods(),
              ])}
              {v.config[3] && (
                <>
                  <p>
                    Pending · {String(v.config[0] / 86400n)} +{" "}
                    {String(v.config[1] / 86400n)} days from {time(v.config[2])}
                  </p>
                  {action(
                    "Apply timing",
                    "executeConfig",
                    () => [id],
                    v.now >= v.config[2],
                  )}
                  {action("Cancel timing", "cancelPendingConfig")}
                </>
              )}
              {(["proposeBeneficiaries", "executeBeneficiaries"] as const).map(
                (fn, i) =>
                  i && !v.change ? null : (
                    <button
                      key={fn}
                      className="secondary"
                      disabled={!ready || (!!i && v.now < v.change)}
                      onClick={() =>
                        run(async () => {
                          if (await d.read<bigint>("nftCount", [id]))
                            throw Error(
                              "Withdraw NFTs before changing shares.",
                            );
                          return send(fn, i ? [id] : [id, people()]);
                        })
                      }
                    >
                      {i ? "Apply new shares" : "Propose replacement shares"}
                    </button>
                  ),
              )}
              {!!v.change && (
                <>
                  <p>Pending from {time(v.change)}</p>
                  {v.pending.map((b) => (
                    <p key={b.account}>
                      {b.shareBps / 100}% · {b.account} · Backup {b.backup}
                    </p>
                  ))}
                  {action("Cancel new shares", "cancelPendingBeneficiaries")}
                </>
              )}
              {action(
                "Close empty vault permanently",
                "closeVault",
                () => [id],
                v.state === 0,
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
function Inventory({ d, id }: { d: Deployment; id: bigint }) {
  const [page, setPage] = useState(0);
  const data = useQuery({
    queryKey: ["assets", ...d.key, String(id), page],
    refetchInterval: 30000,
    retry: false,
    queryFn: async () => {
      const args = [id, BigInt(page * 10), 10n];
      type Item = { collection: Address; tokenId: bigint };
      const [tokens, nfts, multi] = await Promise.all([
        d.read<Address[]>("getTokens", args),
        d.read<Item[]>("getNFTs", args),
        d.read<Item[]>("getERC1155s", args),
      ]);
      const lines = await Promise.all([
        ...tokens.map(async (t) => {
          const qty = await d.read<bigint>("tokenBalances", [id, t]);
          const decimals = await d.client
            .readContract({
              address: t,
              abi: erc20Abi,
              functionName: "decimals",
            })
            .catch(() => undefined);
          return (
            "ERC-20 " +
            t +
            " · " +
            (decimals === undefined
              ? qty + " raw units"
              : formatUnits(qty, decimals))
          );
        }),
        ...nfts.map(
          async (x) =>
            "ERC-721 " +
            x.collection +
            " #" +
            x.tokenId +
            " → share " +
            (
              await d.read<[bigint, bigint, boolean]>("nftRecords", [
                x.collection,
                x.tokenId,
              ])
            )[1],
        ),
        ...multi.map(
          async (x) =>
            "ERC-1155 " +
            x.collection +
            " #" +
            x.tokenId +
            " × " +
            (await d.read<bigint>("erc1155Balances", [
              id,
              x.collection,
              x.tokenId,
            ])),
        ),
      ]);
      return {
        lines,
        more: Math.max(tokens.length, nfts.length, multi.length) === 10,
      };
    },
  });
  return (
    <div className="record">
      {data.data?.lines.map((x) => (
        <p key={x}>{x}</p>
      ))}
      {!data.data?.lines.length &&
        (data.isError
          ? "Asset query failed"
          : data.isPending
            ? "Reading inventory…"
            : "No tokens on this page")}
      {page > 0 && (
        <button className="secondary" onClick={() => setPage(page - 1)}>
          Previous
        </button>
      )}
      {data.data?.more && (
        <button className="secondary" onClick={() => setPage(page + 1)}>
          Next
        </button>
      )}
    </div>
  );
}
