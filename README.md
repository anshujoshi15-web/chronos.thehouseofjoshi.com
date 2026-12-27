# Joshi Chronos Protocol

Implementation of the November 2026 House of Joshi specification: Solidity ^0.8.20 vault, Next.js + Tailwind dashboard, wagmi/viem wallet transactions, and keeper execution. No administrator, proxy, custody service, pause authority, or upgrade key.

## Run

Use Node 22. `npm install` (or `npm ci` after the lockfile is present), `npm run compile`, `npm test`, `npm run dev`. Open http://127.0.0.1:3000. `npm run build` exports the dashboard into `out/`. All reads and writes use the selected blockchain, not a simulated balance.

Connect an injected browser wallet. Deploy the included contract on Sepolia, select the network, and paste its address in Deployment connection. Configuration is saved in this browser. Optional public defaults are in `.env.example`; copy to `.env.local` before building the frontend. A zero or missing deployment address disables transactions. Chain reads may need a production RPC provider in `app/providers.tsx` at scale.

## Deploy the contract

Compile and run the tests first. Export RPC_URL, EXPECTED_CHAIN_ID, and DEPLOYER_PRIVATE_KEY using your secure environment manager, then `npm run deploy`. This spends gas and prints the deployed address and transaction hash. The script rejects a mismatched chain. It does not load `.env` automatically. Do not put private keys in public NEXT_PUBLIC variables or frontend configuration. No on-chain contract has been deployed as part of delivery.

## Use the dashboard

1. Connect a wallet, select its network, enter the deployed JoshiChronosVault address, and save the connection.
2. Initialize once per owner with a distinct nonzero beneficiary, timeout of 1–36500 whole days, and optional native deposit.
3. Check in to reset the timer. Manage the beneficiary, deposit native assets, or approve and deposit ERC-20/ERC-721 assets. Token units use their declared decimals. NFT IDs are integers.
4. The beneficiary enters the owner's address in the portal and can claim strictly after `lastCheckIn + timeoutDuration`.
5. Claiming finalizes inheritance and grants withdrawal authority. Use the recipient and asset fields to withdraw native coins, ERC-20s, and NFTs separately. While active, only the owner can withdraw. Once finalized, only the beneficiary can withdraw. A finalized vault cannot be reopened.

Transactions are simulated before submission, with wallet errors, pending confirmations, receipt failures, disconnected state, and network mismatch handled in the UI. Approvals and deposits are separate wallet transactions. Approval success followed by a canceled deposit leaves allowance in place; revoke it from the token contract or wallet if desired.

## Automation

The vault implements `checkUpkeep(bytes)` and `performUpkeep(bytes)`. Encode a single owner address using `abi.encode(owner)` for checkData; returned performData has the same format. Register one custom-logic upkeep per owner with an automation provider on a supported chain, fund it with the provider's required gas/payment assets, and use that owner's encoded address as checkData. Registration is external and is not performed by this source code.

Alternatively, schedule `npm run keeper` with a process scheduler. Export RPC_URL, EXPECTED_CHAIN_ID, VAULT_ADDRESS, KEEPER_PRIVATE_KEY, and comma-separated VAULT_OWNERS. Run once per minute (for example `* * * * * cd /absolute/checkout && /absolute/path/to/npm run keeper >> /secure/log/path/chronos.log 2>&1` with a separately secured environment). The script checks each owner and finalizes only expired vaults. A keeper can finalize but cannot withdraw or choose a different beneficiary. Repeated or stale keeper submissions revert on-chain. The keeper requires a funded signer; its key is never used in the dashboard.

## Deliberate hardening of the PDF sample

- The supplied sample only flips an active flag; this implementation adds real asset custody, approvals, accounting, and withdrawals.
- Manual `claimVault(owner)` remains beneficiary-only. The separate keeper entry point is permissionless and cannot redirect assets.
- Inheritance uses constant-cost finalization followed by individual withdrawals instead of an unbounded transfer loop. A blocked token or rejecting recipient does not block other assets.
- OpenZeppelin SafeERC20 handles missing token return values, actual received amounts account for inbound transfer fees, and ReentrancyGuard protects transfer functions. Native failed transfers revert accounting changes.
- NFTs are accepted through explicit deposits; accidental safe transfers revert. Raw ERC-721 `transferFrom`, direct ERC-20 transfers, or forced native transfers bypass accounting and cannot be rescued. Deposit only through the provided functions.
- One permanent vault per owner prevents inherited assets from being overwritten by a new vault.

## Security and operational limits

This is an implemented and tested project, not an independently audited financial product. Test on Sepolia and commission an independent security review before funding with valuable assets. The timer measures inactivity, not proof of death, legal entitlement, or identity. The owner can check in, change the beneficiary, deposit, and withdraw after expiry until a claim or keeper finalization lands; competing transactions are resolved by chain ordering. Client countdowns use local wall time; the contract enforces block timestamps. Finalization is irreversible. A beneficiary contract must have its own ability to initiate withdrawals or assets can remain inaccessible.

Unsupported assets include rebasing, reflection, malicious tokens, and tokens whose balance semantics change unexpectedly. Outbound token fees may reduce beneficiary receipts. Token transfer pauses, blacklists, lost beneficiary keys, insufficient keeper gas, RPC outages, and chain congestion can prevent actions. There is no administrator recovery. NFT inventory arrays retain historical deposits, while `nftTracked` determines current custody. Large inventories may require event indexing or pagination to avoid RPC response limits. Historical token entries show zero after withdrawal.

## Validation

`npm test` deploys the compiled Solidity contract to an isolated local EVM and checks invalid configuration, owner isolation, heartbeat resets, beneficiary changes, exact expiry boundary, stale automation, permissionless finalization, native transfer rollback, attempted reentrancy, ERC-20/fee-token accounting, NFT acceptance, beneficiary withdrawals, and prevention of reopening. `npm run build` runs the Next.js compiler and TypeScript checks. Test contracts and local development tools are not part of the dashboard runtime.

## References

- OpenZeppelin ERC-20 utilities: https://docs.openzeppelin.com/contracts/5.x/api/token/erc20
- OpenZeppelin ReentrancyGuard: https://docs.openzeppelin.com/contracts/5.x/api/utils
- wagmi v3 (optional connector dependencies): https://wagmi.sh/react/guides/migrate-from-v2-to-v3

The dashboard uses Next.js 16 and wagmi 3 with the injected wallet connector only. The Solidity dependency is pinned to OpenZeppelin 5.0.2 to retain compatibility with solc 0.8.20; generated package lock pins the installed frontend toolchain.

### Dependency audit scope

The legacy Ganache 7.9.2 local EVM test dependency bundles packages with npm security advisories, including high and critical findings. It is used only for isolated, in-process tests and is not imported into or shipped with the static dashboard. Do not run Ganache as a public RPC server or use it to custody real assets. The frontend uses the patched Zod 4 dependency accepted by abitype. Re-run `npm audit` as advisories change; passing contract tests is not a substitute for an independent audit.
