"use client";
import { useEffect, useState } from "react";
import { type Deployment, type useVault, time } from "./protocol";

export default function Packet({
  id,
  d,
  vault,
}: {
  id: bigint;
  d: Deployment;
  vault: NonNullable<ReturnType<typeof useVault>["data"]>;
}) {
  const [qr, setQr] = useState("");
  const link =
    d.chain.blockExplorers.default.url +
    "/address/" +
    d.target +
    "#writeContract";
  useEffect(() => {
    let active = true;
    import("qrcode")
      .then((m) => m.toDataURL(link, { width: 240 }))
      .then((url) => {
        if (active) setQr(url);
      })
      .catch(() => setQr(""));
    return () => {
      active = false;
    };
  }, [link]);
  const report = [
    "Joshi Chronos · Vault " + id,
    d.chain.name + " · " + d.network,
    "Contract " + d.target,
    "Owner " + vault.owner,
    "Last check-in " + time(vault.last),
    "Timeout (days) " + vault.timeout / 86400n,
    "Grace (days) " + vault.grace / 86400n,
    ...vault.people.map(
      (b, i) =>
        "#" +
        i +
        " " +
        b.account +
        " · " +
        b.shareBps / 100 +
        "% · " +
        (b.accepted ? "accepted" : "unconfirmed") +
        " · backup " +
        b.backup,
    ),
    link,
    "Verify the network, address and current vault details before signing. On a verified explorer use vaults(id) and getBeneficiaries(id). After timeout call initiateClaim(id). After the full grace window call finalizeClaim(id) if still pending. Use withdrawNative, withdrawToken, withdrawNFT or withdrawERC1155 separately from the designated wallet. Never share a recovery phrase.",
  ].join("\n");
  return (
    <details>
      <summary>Family packet & QR</summary>
      <p className="muted">
        Contains public wallet information. Share privately and replace after
        changes. The QR opens the contract explorer.
      </p>
      {qr && (
        <img width="180" height="180" src={qr} alt="Contract explorer QR" />
      )}
      <pre className="whitespace-pre-wrap text-xs my-4">{report}</pre>
      <a
        className="gold"
        download={"chronos-" + id + ".txt"}
        href={"data:text/plain;charset=utf-8," + encodeURIComponent(report)}
      >
        Download packet
      </a>{" "}
      · <a href="/beneficiaries/">Claim instructions</a>
    </details>
  );
}
