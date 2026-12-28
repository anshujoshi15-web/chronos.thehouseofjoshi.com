"use client";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  createPublicClient,
  http,
  isAddress,
  zeroAddress,
  formatEther,
  type Address,
  type Abi,
} from "viem";
import { sepolia, mainnet, base, polygon } from "viem/chains";
import source from "../lib/abi.json";
import house from "../lib/house.json";
import { matchesRuntime } from "../lib/verify.cjs";
export const abi = source as Abi;
export const networks = [sepolia, mainnet, base, polygon];
const clients = networks.map((chain) =>
  createPublicClient({
    chain,
    transport: http(undefined, { timeout: 10000, retryCount: 1 }),
  }),
);
export const valid = (s: string): s is Address =>
  isAddress(s) && s !== zeroAddress;
export function addr(s: string) {
  if (!valid(s)) throw Error("Enter a valid nonzero address.");
  return s;
}
export const time = (t: bigint) => new Date(Number(t) * 1000).toUTCString();
export const states = ["Active", "Grace period", "Finalized", "Closed"];
export type Person = {
  account: Address;
  backup: Address;
  shareBps: number;
  accepted: boolean;
};
export function useDeployment() {
  const [network, setNetwork] = useState(11155111),
    [contract, setContract] = useState("");
  useEffect(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem("chronos-config") || "null",
      );
      const id =
        saved?.network ?? Number(process.env.NEXT_PUBLIC_CHAIN_ID || 11155111);
      if (networks.some((n) => n.id === id)) {
        setNetwork(id);
        const s = saved?.contract ?? process.env.NEXT_PUBLIC_VAULT_ADDRESS;
        if (typeof s === "string") setContract(s);
      }
    } catch {}
  }, []);
  const i = networks.findIndex((n) => n.id === network),
    chain = networks[i],
    client = clients[i],
    unit = chain.nativeCurrency.symbol;
  const target = valid(contract) ? contract : zeroAddress;
  async function read<T>(
    functionName: string,
    args: unknown[] = [],
    blockNumber?: bigint,
  ) {
    return (await client.readContract({
      address: target,
      abi,
      functionName,
      args,
      blockNumber,
    })) as T;
  }
  const key = [network, target];
  const check = useQuery({
    queryKey: ["deployment", ...key],
    enabled: target !== zeroAddress,
    retry: false,
    refetchInterval: 60000,
    queryFn: async () => {
      if (!matchesRuntime(await client.getCode({ address: target })))
        throw Error("No matching contract on this network.");
      const [recipient, creation, nft] = await Promise.all([
        read<Address>("feeRecipient"),
        read<bigint>("creationFee"),
        read<bigint>("nftInheritanceFee"),
      ]);
      if (recipient.toLowerCase() !== house.recipient.toLowerCase())
        throw Error("House fee address mismatch.");
      return { creation, nft, recipient };
    },
  });
  const fees = check.isSuccess ? check.data : undefined;
  const status = !contract
    ? "Unconfigured"
    : !valid(contract)
      ? "Invalid address"
      : check.isPending
        ? "Verifying…"
        : check.isError
          ? check.error.message
          : "Verified code and House wallet";
  const prices = fees
    ? formatEther(fees.creation) +
      " " +
      unit +
      " creation · " +
      formatEther(fees.nft) +
      " " +
      unit +
      " per inherited NFT or ERC-1155 withdrawal"
    : "";
  return {
    network,
    setNetwork,
    contract,
    setContract,
    chain,
    client,
    unit,
    target,
    read,
    key,
    fees,
    status,
    prices,
    check,
  };
}
export type Deployment = ReturnType<typeof useDeployment>;
export function useIds(d: Deployment, owner: string) {
  return useQuery({
    queryKey: ["ids", ...d.key, owner],
    enabled: !!d.fees && valid(owner),
    queryFn: () => d.read<bigint[]>("getOwnerVaults", [owner]),
    refetchInterval: 15000,
    retry: false,
  });
}
export function useVault(d: Deployment, id: bigint) {
  return useQuery({
    queryKey: ["vault", ...d.key, String(id)],
    enabled: !!d.fees && id > 0n,
    retry: false,
    refetchInterval: 12000,
    queryFn: async () => {
      const block = await d.client.getBlock();
      const get = <T>(fn: string, ...args: unknown[]) =>
        d.read<T>(fn, [id, ...args], block.number);
      const [owner, last, timeout, grace, start, final, state, balance] =
        await get<
          [Address, bigint, bigint, bigint, bigint, bigint, number, bigint]
        >("vaults");
      if (owner === zeroAddress) throw Error("Unknown vault ID.");
      const [people, pending, change, config, nonce] = await Promise.all([
        get<Person[]>("getBeneficiaries"),
        get<Person[]>("getPendingBeneficiaries"),
        get<bigint>("pendingBeneficiariesExecuteAfter"),
        get<[bigint, bigint, bigint, boolean]>("pendingConfig"),
        get<bigint>("heartbeatNonce"),
      ]);
      const expiry = state === 1 ? start + grace : last + timeout;
      const remaining = await Promise.all(
        people.map((_, idx) =>
          get<bigint>("nativeEntitlementRemaining", BigInt(idx)),
        ),
      );
      return {
        owner,
        last,
        timeout,
        grace,
        start,
        final,
        state,
        balance,
        people,
        pending,
        change,
        config,
        nonce,
        expiry,
        remaining,
        now: block.timestamp,
      };
    },
  });
}
