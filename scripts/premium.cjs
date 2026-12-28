// Operator job. The dashboard never sees service credentials or recipients.
const {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
} = require("node:fs");
const { join } = require("node:path");
const { Contract, JsonRpcProvider } = require("ethers");
const { matchesRuntime } = require("../lib/verify.cjs");
const env = process.env;
function requireValue(key) {
  if (!env[key]) throw Error("Missing " + key);
  return env[key];
}
function eligible(subscription, price) {
  const plan = subscription.items.data.find((x) => x.price.id === price)?.price;
  return (
    subscription.status === "active" &&
    plan?.unit_amount === 4900 &&
    plan.currency === "usd" &&
    plan.recurring?.interval === "year" &&
    plan.recurring?.interval_count === 1
  );
}
function reminder(v, now) {
  if (v.state > 1n) return null;
  const grace = v.state === 1n;
  const deadline = grace
    ? v.claimInitiatedAt + v.grace
    : v.lastCheckIn + v.timeout;
  const days = Number(deadline - now) / 86400;
  const stage = [0, 1, 7, 30].find((limit) => days <= limit);
  if (!grace && stage === undefined) return null;
  return {
    key: [v.state, deadline, stage ?? "started"].join("-"),
    text:
      "Joshi Chronos: " +
      (grace ? "Claim pending. Grace deadline" : "Heartbeat deadline") +
      " " +
      new Date(Number(deadline) * 1000).toUTCString() +
      ". Check your vault directly. Never share your recovery phrase.",
  };
}
async function request(url, options) {
  const res = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw Error("Provider request failed: HTTP " + res.status);
  return res.json();
}
async function dispatch(channel, to, text, key) {
  if (channel === "email") {
    return request("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + requireValue("RESEND_API_KEY"),
        "Content-Type": "application/json",
        "Idempotency-Key": key,
      },
      body: JSON.stringify({
        from: requireValue("REMINDER_FROM"),
        to: [to],
        subject: "Joshi Chronos vault update",
        text,
      }),
    });
  }
  const sid = requireValue("TWILIO_ACCOUNT_SID");
  return request(
    "https://api.twilio.com/2010-04-01/Accounts/" +
      encodeURIComponent(sid) +
      "/Messages.json",
    {
      method: "POST",
      headers: {
        Authorization:
          "Basic " +
          Buffer.from(sid + ":" + requireValue("TWILIO_AUTH_TOKEN")).toString(
            "base64",
          ),
      },
      body: new URLSearchParams({
        From: requireValue("SMS_FROM"),
        To: to,
        Body: text,
      }),
    },
  );
}
async function main() {
  const live = env.SEND_REMINDERS === "yes";
  const dir = requireValue("CHRONOS_PRIVATE_DIR");
  const rows = JSON.parse(readFileSync(join(dir, "members.json"), "utf8"));
  const p = new JsonRpcProvider(requireValue("RPC_URL"));
  const chain = String((await p.getNetwork()).chainId);
  if (chain !== requireValue("EXPECTED_CHAIN_ID")) throw Error("Wrong chain");
  const target = requireValue("VAULT_ADDRESS");
  const contract = new Contract(target, require("../lib/abi.json"), p);
  if (
    !matchesRuntime(await p.getCode(target)) ||
    (await contract.feeRecipient()) !== require("../lib/house.json").recipient
  )
    throw Error("Vault mismatch");
  const block = await p.getBlock("latest");
  const now = BigInt(block.timestamp);
  const month = new Date(Number(now) * 1000).toISOString().slice(0, 7);
  const state = join(dir, "deliveries");
  mkdirSync(state, { recursive: true, mode: 0o700 });
  for (const row of rows) {
    try {
      if (
        row.optIn !== true ||
        row.chainId !== Number(chain) ||
        row.contract !== target
      )
        continue;
      if (
        !/^sub_[a-zA-Z0-9]+$/.test(row.subscription) ||
        !/^\d+$/.test(row.vaultId)
      )
        throw Error("Invalid subscription record");
      const sub = await request(
        "https://api.stripe.com/v1/subscriptions/" + row.subscription,
        {
          headers: {
            Authorization: "Bearer " + requireValue("STRIPE_SECRET_KEY"),
          },
        },
      );
      if (!eligible(sub, requireValue("STRIPE_PRICE_ID"))) continue;
      const v = await contract.vaults(row.vaultId);
      if (v.owner.toLowerCase() !== row.owner.toLowerCase() || v.state === 3n)
        continue;
      const jobs = [];
      const alert = reminder(v, now);
      if (alert)
        for (const channel of ["email", "sms"])
          if (row[channel] && row[channel + "Verified"] === true)
            jobs.push({ ...alert, channel });
      if (row.report === true && row.emailVerified === true && row.email) {
        const people = await contract.getBeneficiaries(row.vaultId);
        jobs.push({
          key: month,
          channel: "email",
          text:
            "Monthly Chronos report. State: " +
            ["active", "claim pending", "finalized"][Number(v.state)] +
            ". Last check-in: " +
            new Date(Number(v.lastCheckIn) * 1000).toUTCString() +
            ". Confirmed shares: " +
            people.filter((b) => b.accepted).length +
            " of " +
            people.length +
            ". Token contracts: " +
            (await contract.tokenCount(row.vaultId)) +
            ". NFTs: " +
            (await contract.nftCount(row.vaultId)) +
            ". ERC-1155 positions: " +
            (await contract.erc1155Count(row.vaultId)) +
            ".",
        });
      }
      for (const job of jobs) {
        const key = [
          chain,
          target,
          row.subscription,
          row.vaultId,
          job.channel,
          job.key,
        ].join("-");
        const file = join(state, key);
        if (existsSync(file)) continue;
        if (!live) {
          console.log("Dry run: due", job.channel, job.key);
          continue;
        }
        writeFileSync(file, "pending", { flag: "wx", mode: 0o600 });
        await dispatch(job.channel, row[job.channel], job.text, key);
        writeFileSync(file, "accepted");
      }
    } catch (e) {
      console.error(
        "Member processing failed. Check provider and delivery state before retrying.",
      );
      process.exitCode = 1;
    }
  }
}
module.exports = { eligible, reminder };
if (require.main === module)
  main().catch((e) => {
    console.error("Premium job stopped. Check configuration and connectivity.");
    process.exitCode = 1;
  });
