"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatEther, parseAbiItem, hexToString, zeroAddress } from "viem";
import {
  networks,
  useDeployment,
  useIds,
  useVault,
  states,
  time,
  valid,
} from "../protocol";
import house from "../../lib/house.json";
import runtime from "../../lib/runtime.json";

export default function Admin() {
  const d = useDeployment();
  const cache = useQueryClient();
  const [owner, setOwner] = useState(""),
    [number, setNumber] = useState(""),
    [notice, setNotice] = useState("");
  const id = /^[1-9]\d{0,76}$/.test(number) ? BigInt(number) : 0n;
  const ids = useIds(d, owner);
  const vault = useVault(d, id);
  const v = d.fees && vault.isSuccess ? vault.data : undefined;
  const explorer = d.chain.blockExplorers.default.url;
  const block = useQuery({
    queryKey: ["block", d.network],
    queryFn: () => d.client.getBlock(),
    refetchInterval: 30000,
    retry: false,
  });
  const ledger = useQuery({
    queryKey: ["fees", ...d.key],
    enabled: !!d.fees,
    retry: false,
    refetchInterval: 60000,
    queryFn: async () => {
      const end = await d.client.getBlockNumber();
      return d.client.getLogs({
        address: d.target,
        event: parseAbiItem(
          "event FeePaid(uint256 indexed vaultId,address indexed asset,uint256 amount,bytes32 kind)",
        ),
        fromBlock: end > 499n ? end - 499n : 0n,
        toBlock: end,
        strict: true,
      });
    },
  });
  function save() {
    if (!d.fees) return;
    try {
      localStorage.setItem(
        "chronos-config",
        JSON.stringify({ network: d.network, contract: d.contract }),
      );
      setNotice("Saved for this browser. Return to the dashboard.");
    } catch {
      setNotice("Browser storage unavailable.");
    }
  }
  return (
    <main className="max-w-7xl mx-auto px-5 md:px-10 py-7">
      <header className="flex flex-wrap items-center justify-between border-b pb-6 gap-4">
        <a href="/" className="flex items-center gap-3">
          <img src="/hoj-chronos.png" width="54" alt="" />
          <span className="brand">
            CHRONOS <span className="gold">PROTOCOL</span>
          </span>
        </a>
        <a href="/" className="secondary">
          ← Vault dashboard
        </a>
      </header>
      <section className="my-10">
        <p className="eyebrow">Protocol oversight · Read only</p>
        <h1>
          Admin <em>console</em>
        </h1>
        <p className="muted">
          Inspect public records. This console cannot move funds or change
          beneficiaries.
        </p>
      </section>
      <div className="summary grid md:grid-cols-3">
        {[
          [d.chain.name, "Chain ID " + d.network],
          [
            "Latest block",
            block.isError
              ? "RPC unavailable"
              : block.data?.number.toLocaleString("en-US") || "Connecting…",
          ],
          ["Vault bytecode", d.status],
        ].map(([label, value]) => (
          <div key={label} className="panel">
            <p className="eyebrow">{label}</p>
            <p className="mt-4">{value}</p>
          </div>
        ))}
      </div>
      <div className="grid lg:grid-cols-2 gap-5 my-5">
        <section className="panel stack">
          <p className="eyebrow">01 / Deployment</p>
          <h2>Verify contract</h2>
          <p className="muted">
            Test assets only. Confirm the address and fees independently. A
            runtime match cannot identify an intended deployment.
          </p>
          <label>
            Network
            <select
              id="network"
              value={d.network}
              onChange={(e) => {
                d.setNetwork(Number(e.target.value));
                d.setContract("");
                setNotice("");
                setNumber("");
              }}
            >
              {networks.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            JoshiChronosVault address
            <input
              value={d.contract}
              onChange={(e) => {
                d.setContract(e.target.value.trim());
                setNotice("");
                setNumber("");
              }}
            />
          </label>
          {d.fees && (
            <p className="gold">
              {d.prices} · 0.5% native and ERC-20 inheritance
            </p>
          )}
          <button
            className="action"
            disabled={!d.fees || d.check.isFetching}
            onClick={save}
          >
            Save to this browser
          </button>
          <p role="status">{notice}</p>
          <details>
            <summary>Normalized runtime hash</summary>
            <code>{runtime.hash}</code>
          </details>
        </section>
        <section className="panel stack">
          <p className="eyebrow">02 / Monitoring</p>
          <h2>Vault lookup</h2>
          <p className="muted">
            House fee wallet ·{" "}
            <a className="gold" href={explorer + "/address/" + house.recipient}>
              {house.recipient} ↗
            </a>
          </p>
          <button
            className="secondary"
            onClick={() => {
              setOwner(house.recipient);
              setNumber("");
            }}
          >
            Use for lookup
          </button>
          <label>
            Owner address
            <input
              value={owner}
              onChange={(e) => {
                setOwner(e.target.value.trim());
                setNumber("");
              }}
            />
          </label>
          {d.fees &&
            owner &&
            (!valid(owner)
              ? "Invalid address"
              : ids.isError
                ? "Lookup failed"
                : ids.isPending
                  ? "Reading…"
                  : !ids.data?.length
                    ? "No vaults"
                    : ids.data.map((x) => (
                        <button
                          className="secondary"
                          key={String(x)}
                          onClick={() => setNumber(String(x))}
                        >
                          #{String(x)}
                        </button>
                      )))}
          <label>
            Vault ID
            <input
              value={number}
              onChange={(e) => setNumber(e.target.value.trim())}
            />
          </label>
          {vault.isError && d.fees && <p>{vault.error.message}</p>}
          {v && (
            <div className="record">
              <a className="gold" href={"/?vault=" + id}>
                Open vault #{number} →
              </a>
              <p>Owner {v.owner}</p>
              <p>
                {states[v.state]} · {formatEther(v.balance)} {d.unit}
              </p>
              <p>Last heartbeat {time(v.last)}</p>
              {v.state < 2 && <p>Deadline {time(v.expiry)}</p>}
              {v.people.map((b) => (
                <p key={b.account}>
                  {b.account} · {b.shareBps / 100}% ·{" "}
                  {b.accepted ? "Accepted" : "Unconfirmed"}
                </p>
              ))}
            </div>
          )}
        </section>
      </div>
      <section className="panel stack">
        <h2>House fee ledger</h2>
        <p className="muted">
          FeePaid events · latest 500 blocks · ERC-20 values in base units
        </p>
        {!d.fees
          ? "Verify a contract first."
          : ledger.isError
            ? "RPC log query failed."
            : ledger.isPending
              ? "Reading events…"
              : !ledger.data.length
                ? "No payments in this range."
                : ledger.data
                    .slice()
                    .reverse()
                    .map((l) => (
                      <p key={l.transactionHash + l.logIndex}>
                        <a
                          className="gold"
                          href={explorer + "/tx/" + l.transactionHash}
                        >
                          Block {String(l.blockNumber)} ↗
                        </a>{" "}
                        · Vault #{String(l.args.vaultId)} ·{" "}
                        {hexToString(l.args.kind, { size: 32 })} ·{" "}
                        {l.args.asset === zeroAddress
                          ? formatEther(l.args.amount) + " " + d.unit
                          : l.args.amount + " units of " + l.args.asset}
                      </p>
                    ))}
        <button className="secondary" onClick={() => cache.invalidateQueries()}>
          Refresh data
        </button>
      </section>
    </main>
  );
}
