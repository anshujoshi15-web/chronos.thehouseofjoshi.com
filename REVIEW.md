# Joshi Chronos independent review brief

No external review has been performed. Use only test assets. The dashboard has no preconfigured vault address.

## Reproduce

Use Node 22 or 24. Run `npm ci`, `npm run compile`, `npm test`, then `npm run build`. The compiler is solc 0.8.20 with optimizer runs set to 200. Compare the generated lib/runtime.json with the deployed runtime hash. The deployment script also compares the complete runtime after mining. A match confirms the implementation only. Verify the network and address separately.

## Review scope

- Check that each owner's native and token balances and NFT ownership remain isolated through deposits, withdrawals and finalization.
- Verify the strict expiry boundary, check-in and claim ordering, beneficiary replacement and permissionless upkeep. Verify finalization cannot redirect assets or reopen a vault.
- Review token approval sequencing, callback behavior, fee accounting, failed transfers, unexpected direct transfers and inventory growth. See README for unsupported assets.
- Review signer and chain changes between approval and deposit, failed receipts, RPC failures and local configuration. Confirm the UI does not accept incompatible contracts.
- Record the exact source digest, findings by severity, fixes, retest evidence and residual risks in the independent report.

## Sepolia acceptance

Use a funded test signer in a secure environment. Set EXPECTED_CHAIN_ID to 11155111 and supply RPC_URL and DEPLOYER_PRIVATE_KEY only to the deployment process. Run `npm run deploy`. Record the transaction receipt and verify source against the compiled artifact. Configure the returned address on Sepolia. Use separate owner and beneficiary wallets. Initialize a one-day vault, deposit test assets, check in, verify the deadline moved, then wait until strictly after expiry. Claim, withdraw each asset and compare balances and ownership. Check rejected and successful network changes in a real injected wallet. No public-chain acceptance run has been completed.
