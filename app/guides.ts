export const repo =
  "https://github.com/anshujoshi15-web/chronos.thehouseofjoshi.com";

type Guide = {
  title: string;
  intro: string;
  sections: [string, string][];
  action: [string, string];
};
const checkout = process.env.NEXT_PUBLIC_PREMIUM_URL || "";
const support = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "";
const premiumReady =
  /^https:\/\/buy\.stripe\.com\/[a-zA-Z0-9_]+$/.test(checkout) &&
  /^[a-zA-Z0-9.+_-]+@[a-zA-Z0-9.-]+$/.test(support);
export const guides = {
  premium: {
    title: "Premium services",
    intro: premiumReady
      ? "Optional annual plan · $49 USD per year."
      : "Enrollment is closed. The proposed annual plan is $49 USD.",
    sections: [
      [
        "Heartbeat reminders",
        "Opt in to email or SMS alerts at 30 days, 7 days, 1 day and the deadline. A reminder cannot check in for you. Keep an independent calendar reminder.",
      ],
      [
        "Monthly reports",
        "Receive a summary of your vault state, latest heartbeat, confirmed designations and asset counts by email.",
      ],
      [
        "Priority support",
        premiumReady
          ? "Contact " +
            support +
            " to verify enrollment, manage notifications or request billing assistance."
          : "Priority support will open with enrollment. Public troubleshooting information remains free.",
      ],
      [
        "Your choice",
        "Subscriptions renew annually when enabled. Vault access, multiple beneficiaries, check-ins, claims and withdrawals work independently of your subscription. Cancelling the plan cannot change your vault.",
      ],
    ],
    action: premiumReady
      ? ["Review annual checkout ↗", checkout]
      : ["Help and support", "/support/"],
  },
  about: {
    title: "About Chronos",
    intro:
      "Joshi Chronos is a digital inheritance project from The House of Joshi. It uses a timer to determine when a beneficiary can take control of a vault.",
    sections: [
      [
        "What the vault covers",
        "Only assets deposited through the vault are included. Connecting a wallet leaves the rest of its assets outside the protocol.",
      ],
      [
        "Who has control",
        "Owners set up to ten shares and optional backups. After finalization, each beneficiary can withdraw their allocation. The House receives disclosed fees and cannot redirect vault assets.",
      ],
      [
        "Project status",
        "The dashboard and contract source are available for testing. No official deployment address is configured in this release. The smart contract has not received an independent audit.",
      ],
    ],
    action: ["How it works", "/how-it-works/"],
  },
  "how-it-works": {
    title: "How it works",
    intro:
      "The vault starts a countdown when you create it. Each confirmed heartbeat starts the full countdown again.",
    sections: [
      [
        "Choose a time limit",
        "With a 365-day timeout, a heartbeat on day 300 starts another 365 days. Owner deposits and withdrawals also reset the timer. A delegate can check in but cannot withdraw as a delegate.",
      ],
      [
        "Keep the vault active",
        "Beneficiary replacements and shorter time limits require a seven-day wait and execution. Increases without decreases apply immediately. Review NFT assignments before changing the order or number of shares.",
      ],
      [
        "Understand the deadline",
        "Anyone can initiate a claim after timeout. This starts a separate grace period. A heartbeat cancels a pending claim. After grace, anyone may finalize on-chain. Until finalization, transaction order matters.",
      ],
      [
        "Withdraw separately",
        "Finalization permanently transfers withdrawal authority. The beneficiary then requests each withdrawal separately.",
      ],
    ],
    action: ["Read the setup guide", "/getting-started/"],
  },
  "getting-started": {
    title: "Getting started",
    intro:
      "Use Sepolia and test assets only. You need a browser wallet, test ETH for network fees and a verified test deployment.",
    sections: [
      [
        "Connect to the correct deployment",
        "Open the admin console, choose Sepolia and enter the deployed vault contract address. Confirm the address with the deployer and check the runtime match. Save the settings, return to the dashboard and connect your wallet.",
      ],
      [
        "Initialize your test vault",
        "Choose one to ten separate beneficiary wallets with shares totaling 100%. Assign distinct optional backups. Set 30–36,500 days for inactivity and 7–180 days for grace. Review the creation fee and test a tiny deposit. Each new vault gets its own ID.",
      ],
      [
        "Test a deposit",
        "Use Assets & withdrawals on the dashboard. Tokens and NFTs can require a separate approval. Review each wallet prompt and verify the resulting vault balance.",
      ],
      [
        "Practice a check-in",
        "Ask each beneficiary to accept from their own wallet. Test a heartbeat, verify the deadline, set a separate reminder and share the family packet privately. Keep your estate documents aligned with your designations.",
      ],
    ],
    action: ["Check a deployment", "/admin/"],
  },
  beneficiaries: {
    title: "Beneficiary guide",
    intro:
      "To inspect a vault, you need its network, contract address and vault ID. You never need the owner’s recovery phrase.",
    sections: [
      [
        "Confirm your designation",
        "Open Vault lookup in the admin console. Check the owner, beneficiary and deadline against the information the owner shared with you.",
      ],
      [
        "Claim after expiry",
        "Open the vault by ID and accept your designation. Anyone may start the grace period after timeout. If the owner or delegate checks in, the claim cancels. Once grace has elapsed, finalize if still pending. Acceptance verifies control but is not required for withdrawal.",
      ],
      [
        "Receive assets",
        "Use a designated wallet. Enter gross amounts and a recipient for each withdrawal. After 365 days from finalization, the assigned backup can also take the remaining share. The primary retains access to that same remainder.",
      ],
      [
        "If the dashboard is offline",
        "Open the verified contract on the correct network explorer. Read vaults(id), getBeneficiaries(id) and nativeEntitlementRemaining(id,index). For inventory, call getTokens, getNFTs or getERC1155s with the vault ID, offset 0 and limit 10. Increase the offset by 10 for each page.",
      ],
      [
        "Explorer transactions",
        "Use Write Contract and connect the correct wallet. Call initiateClaim(id) after expiry and finalizeClaim(id) after grace. Once claimed, use withdrawNative(id,wei,recipient) or withdrawToken(id,token,baseUnits,recipient). For withdrawNFT(id,collection,tokenId,recipient,fromShare) and withdrawERC1155(id,collection,tokenId,units,recipient,fromShare), set fromShare to true with zero value to use native entitlement or false and attach nftInheritanceFee() in native currency.",
      ],
    ],
    action: ["Open beneficiary portal", "/#owner"],
  },
  fees: {
    title: "Fees & costs",
    intro:
      "The House receives a creation fee and fees on inherited withdrawals. Confirm the immutable rates and recipient in the console before signing.",
    sections: [
      [
        "Vault actions",
        "The Sepolia configuration uses 0.001 test ETH per vault. Any additional value is credited as the first deposit. Check-ins, deposits, beneficiary updates and owner withdrawals have no platform fee.",
      ],
      [
        "Claims and withdrawals",
        "Inherited native and ERC-20 withdrawals cost 0.5% of the gross amount, rounded up in base units. For 1, 10 and 100 ETH, the House receives 0.005, 0.05 and 0.5 ETH. Recipients receive 0.995, 9.95 and 99.5 ETH respectively. Very small amounts may be impossible to withdraw. Tokens may impose additional charges.",
      ],
      [
        "NFT withdrawals",
        "The test configuration charges 0.001 test ETH per inherited ERC-721 withdrawal or ERC-1155 withdrawal call. Pay from your wallet or remaining native share. Polygon pricing is undecided.",
      ],
      [
        "Optional premium",
        "Planned at $49 per year for email and SMS reminders, reports and priority support. Enrollment is not live. Subscription status never controls vault rights or the number of beneficiaries.",
      ],
      [
        "Network and automation costs",
        "Sending transactions requires network gas. Approvals, claims and withdrawals may each require a transaction. Check your wallet’s estimate before signing. An external keeper may require separate funding.",
      ],
    ],
    action: ["Review supported assets", "/networks/"],
  },
  networks: {
    title: "Networks & assets",
    intro:
      "The interface supports four networks. Each network requires its own deployment and has separate balances and deadlines.",
    sections: [
      [
        "Sepolia · 11155111",
        "The default testing network uses test ETH. A network appearing in the menu does not establish that a vault contract has been deployed there.",
      ],
      [
        "Ethereum · 1, Base · 8453 and Polygon · 137",
        "Ethereum and Base use ETH. Polygon uses POL. The current release is intended for test assets only. There is no cross-chain transfer feature.",
      ],
      [
        "Supported asset types",
        "The contract handles native currency, ERC-20, ERC-721 and ERC-1155 assets. Rebasing and reflection tokens are unsupported. Use explicit deposit actions so the vault can record ownership.",
      ],
    ],
    action: ["Open the network selector", "/admin/#network"],
  },
  security: {
    title: "Security & risks",
    intro:
      "Chronos has local automated tests. An independent security audit and public testnet validation are still outstanding.",
    sections: [
      [
        "Check the destination",
        "Confirm the network and contract address independently. Matching runtime code can exist at multiple addresses. Never send assets directly to the House wallet or a contract address as a vault deposit.",
      ],
      [
        "Protect the timer",
        "A missed check-in can permanently transfer control even while the owner is alive. The contract cannot determine death or verify a person’s identity.",
      ],
      [
        "Review allowances",
        "An approval can remain in effect if a later deposit fails or is cancelled. Check outstanding permissions in your wallet. The contract provides no administrator recovery function.",
      ],
      [
        "Reporting concerns",
        "Keep sensitive details, credentials and exploit instructions out of public issues. A dedicated private reporting channel has not been published.",
      ],
    ],
    action: [
      "Read the contract ↗",
      repo + "/blob/main/contracts/JoshiChronosVault.sol",
    ],
  },
  faq: {
    title: "Frequently asked questions",
    intro:
      "Answers for owners and beneficiaries using the current version of Chronos.",
    sections: [
      [
        "Does connecting grant access to my wallet?",
        "Connecting identifies your account. Assets enter the vault through deposit transactions. Review any separate token approval carefully.",
      ],
      [
        "Can I name multiple beneficiaries?",
        "Yes. Assign up to ten shares in increments of 0.01%. The first share gets rounding remainders. Each ERC-721 is assigned to a single share by index.",
      ],
      [
        "Does a missed heartbeat transfer everything immediately?",
        "No. The vault must be finalized on-chain after expiry. The beneficiary then withdraws assets individually.",
      ],
      [
        "Can I reopen a finalized vault?",
        "No. Finalization is permanent. You may create another vault with a new ID.",
      ],
      [
        "Will Chronos remind me?",
        "The dashboard alone does not send reminders. Schedule your own reminders and verify each check-in on-chain.",
      ],
    ],
    action: ["Troubleshoot a problem", "/support/"],
  },
  support: {
    title: "Help & support",
    intro:
      "Start with the network and contract address. Most dashboard controls stay disabled until the selected deployment is verified.",
    sections: [
      [
        "Wallet offline",
        "Open the dashboard in a browser with an injected wallet. Unlock it, allow the connection and select the same network in both places.",
      ],
      [
        "Contract mismatch",
        "Check that you entered the vault address rather than a wallet address. If the code differs, stop and confirm the exact build with the deployer. For an RPC error, refresh the console and check the latest block.",
      ],
      [
        "Transaction pending",
        "Look up the transaction hash in the network explorer before retrying. For a failed deposit, check whether a previous approval succeeded.",
      ],
      [
        "Report a dashboard bug",
        "GitHub Issues is public. Include your browser, network and steps to reproduce. Remove identifying details and wallet information from screenshots. Never post private keys, recovery phrases or security-sensitive findings.",
      ],
    ],
    action: ["Open GitHub Issues ↗", repo + "/issues"],
  },
  privacy: {
    title: "Privacy notice",
    intro:
      "This notice describes the data used by the current dashboard, wallet connection and public blockchain queries.",
    sections: [
      [
        "In your browser",
        "Saving a deployment stores its network and contract address in local storage. Wallet software can remember connection preferences. Clear site data to remove local settings and manage permissions in your wallet.",
      ],
      [
        "Network requests",
        "The hosting provider receives web requests. Blockchain RPC providers receive queries such as contract and owner addresses and may see your IP address. Looking up a vault can send a query even without a connected wallet.",
      ],
      [
        "Public records",
        "Transactions can expose wallet addresses, beneficiaries, activity times and amounts. Clearing browser data cannot erase blockchain history.",
      ],
      [
        "Optional services",
        "If you enroll, payment processing is handled by Stripe. An operator links the subscription to the vault and verified contact channels. Email and SMS providers process opted-in messages. Never send keys or wallet secrets to enroll.",
      ],
      [
        "External services",
        "Wallet providers, explorers and GitHub operate under their own privacy practices. Avoid including personal or financial details in public support reports.",
      ],
    ],
    action: ["Review security risks", "/security/"],
  },
  terms: {
    title: "Terms of use",
    intro:
      "Chronos is experimental software for testing a digital asset vault. Use this release with test assets only.",
    sections: [
      [
        "Using the dashboard",
        "Only connect wallets you are authorized to use. Review the network, recipient, amounts, permissions and wallet prompts before confirming a transaction.",
      ],
      [
        "Your responsibilities",
        "Keep access to your wallet, check your beneficiary address and monitor the deadline. The House cannot recover lost keys, reverse a finalized claim or restore assets sent to an incorrect address.",
      ],
      [
        "Availability",
        "Wallet services, network access, automation and the interface may be interrupted. The contract timer continues on-chain even if the dashboard is unavailable.",
      ],
      [
        "Estate planning",
        "The protocol enforces wallet and timing rules. It does not establish legal inheritance rights or replace a will. Consult a qualified adviser about your circumstances.",
      ],
    ],
    action: ["Read the privacy notice", "/privacy/"],
  },
} satisfies Record<string, Guide>;
