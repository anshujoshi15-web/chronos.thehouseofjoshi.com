# Joshi Chronos

Chronos is a public, ownerless EVM inheritance vault with inactivity and grace periods. This repository contains an **unaudited test build**. No official on-chain address is configured. The House receives fees and has no power to recover a vault. See [review notes](REVIEW.md) before attempting deployment.

## Build and verify locally

Use Node 22 or 24. From the repository root, run these commands.

```sh
npm ci
npm run compile
node scripts/check-explorer.cjs
npm test
npm run build
node scripts/check-export.cjs
npm run dev
```

Open http://127.0.0.1:3000/ and /admin/. For the static export, set NEXT_PUBLIC_SITE_URL to the intended HTTPS origin and run `npm run build`. Publish only `out/`. No signing keys belong in the browser, repository or public build variables.

The Solidity 0.8.24 compiler uses via-IR, Shanghai, optimizer 200 and OpenZeppelin 5.1.0. Compilation writes the ABI and normalized runtime manifest under lib/ and explorer input under artifacts/standard-input.json. The runtime manifest excludes compiler-declared immutable bytes. The UI checks the House recipient separately and displays live fixed fees. Matching code does not identify the official instance. Confirm the full address and fees on an independent explorer.

## Vault lifecycle

- One wallet can create multiple vault IDs. Assign one to ten distinct primary addresses, optional unique backups and positive shares totaling 10,000 basis points. The first share gets any integer remainder. An ERC-721 follows one beneficiary index. Withdraw NFTs before changing the list.
- Timeout is 30–36,500 days. Grace is 7–180 days. The dashboard defaults to 365 and 30. Owners can check in, designate a delegate, or sign a one-hour EIP-712 heartbeat packet for another wallet to submit. Signing alone does not update the chain. A delegate can indefinitely delay inheritance.
- Owner deposits and withdrawals reset the timer. Replacing shares or reducing timing requires a seven-day delay and a separate execution. Both types of pending changes can be cancelled. Beneficiaries should accept and check their entry. Acceptance is advisory. Owners can close empty active vaults.
- Anyone can initiate after the strict inactivity deadline. A successful heartbeat before finalization cancels a pending claim. Anyone may finalize strictly after grace. Finalization is irreversible. After another 365 days a backup can access the remaining share alongside the primary.
- Use only the vault deposit functions. Native and ERC-20 direct transfers may become burnable surplus. Raw NFTs can be lost. ERC-1155 operator approval persists until revoked. Test small deposits and verify balances before relying on any token. Avoid rebasing and unusual transfer semantics.
- Give beneficiaries the network, contract address, vault ID, asset details and a fresh family packet. Verify their wallet access. Keep separate calendar reminders and aligned estate documents. See /beneficiaries/ for raw explorer instructions.

## Fees

The Sepolia defaults are 0.001 test ETH per creation and per inherited ERC-721 or ERC-1155 withdrawal call. Creation value above that fee becomes principal. Native and ERC-20 inherited withdrawals incur 50 bps rounded up, uncapped. A one-unit withdrawal reverts. Owners pay no platform fees for deposits, changes, heartbeat or withdrawals. Gas applies. FeePaid is the payment event. Check FeeAccrued, TokenFeeAccrued and balances for unpaid fees. Only the fixed recipient may collect accruals. The admin ledger is a short recent window, not a lifetime total.

## Sepolia rehearsal

1. Reconcile the original source and review the open risks in REVIEW.md. Confirm the immutable House wallet in lib/house.json character by character. Use a funded test signer and a secure process environment. Do not send private keys to a chat or store them in a public variable.
2. Set RPC_URL, EXPECTED_CHAIN_ID=11155111, DEPLOYER_PRIVATE_KEY and CONFIRM_FEE_RECIPIENT. Run `npm run deploy` only when authorized to spend gas. The scripts read process variables, not .env files. Record the emitted address, chain ID, transaction and constructor arguments. Verify source on the network explorer with the generated standard JSON input and exactly the same constructor arguments.
3. In /admin/ select the network, verify recipient and fees, save the contract locally and return to the dashboard. Public builds can set NEXT_PUBLIC_CHAIN_ID and NEXT_PUBLIC_VAULT_ADDRESS. Never use the House fee wallet as the vault contract address.
4. Test creation, two shares and backups, acceptance, delegate and relayed check-ins, all four asset types, claim cancellation, re-expiry, finalization, withdrawals and fee events. Use local time travel only in tests. The shortest Sepolia lifecycle is over 37 days. Check every beneficiary and the raw explorer fallback.
5. Before any production deployment resolve review findings, obtain an independent audit, publish tests, arrange a bounty, select the chain and confirm fixed fees. Base, Ethereum and Polygon require explicit CREATION_FEE_WEI and NFT_FEE_WEI. POL amounts remain undecided. No deployment command is part of build or tests.

## Operations

Run `npm run keeper` from a secure scheduler with RPC_URL, EXPECTED_CHAIN_ID, VAULT_ADDRESS, KEEPER_PRIVATE_KEY and comma-separated VAULT_IDS. It checks each ID, initiates or finalizes when due and spends keeper gas. Alternatively register one custom upkeep per ID using abi.encode(uint256 vaultId). A public caller cannot choose the recipient. No keeper is currently registered.

See [premium operations](PREMIUM.md) for optional off-chain services. The vault does not consult subscription status.
