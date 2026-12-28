# Review status and release gates

The December 27, 2026 PDF supplied Appendix A source and Appendix B test names. The separate Foundry files were unavailable. The source transcribed from the PDF has 975 lines and MD5 1db53407262f28bef56a36cac92e488b. The package lists 983 lines and c3570b34e8c2862bb3e6caa1caa0f23d. Both report 23,016 runtime bytes, which does not prove source equivalence. Compare the original .sol and compiler input before deployment. REVIEW-SHA256.txt identifies this checkout's source inputs.

The local Node/Ganache suite recreates the 41 named scenarios, including a 256-sample on-chain fee check, plus runtime verification, batch custody, cancellations, rollback, mock wallet and premium policy tests. Test gas estimates include headroom for a block timestamp change. These results do not reproduce an external audit, a Foundry run, or Slither. No public-chain rehearsal, audit or bounty has been completed.

## Items requiring independent review

- ERC-721 assignments store indices. Shrinking or reordering the list can strand or redirect an NFT. The UI checks inventory before proposing and executing. A direct call, a pending change or a competing transaction bypasses UI precautions. Require a contract-level invariant before using valuable assets.
- Repeated backups and address rotation can produce ambiguous share selection. The first matching index wins, with primaries taking precedence. Require globally unique live roles across changes and rotations.
- Review fee delivery to rejecting recipients, fee-on-transfer, false-return and no-return token behavior. Tiny balances may remain trapped by rounded-up fees. Verify accounting and surplus handling under nonstandard token behavior.
- Check the heartbeat delegate lifetime, signed authorization expiry, stale upkeep, owner activity during grace, and pending actions around finalization. Acceptance is not required. A compromised owner can still withdraw.
- Confirm off-chain identity and consent, independent RPC and wallet behavior, cache invalidation, transaction ordering, and failure recovery for interrupted approvals. A locally saved contract address is not an endorsement.
- Static analysis, independent review, source reconciliation and explicit production decisions must precede mainnet use. Retest any fixes and update the release digest. The immutable recipient and rates cannot be changed after deployment.

## Local results

48 Node tests passed, including all 41 named package scenarios as reconstructed. The local gas report for a one-share vault was 253,979 for creation, 32,530 for check-in, 54,146 for initiation, 36,437 for finalization and 126,360 for inherited native withdrawal. These are local observations and vary with calldata and chain. The mobile and desktop interfaces still require full wallet acceptance testing against an actual deployment. No external messaging or billing provider was exercised.
