export const repo = 'https://github.com/anshujoshi15-web/chronos.thehouseofjoshi.com'

type Guide = {
  title: string
  intro: string
  sections: [string,string][]
  action: [string,string]
}
export const guides = {
  about: {
    title:'About Chronos',
    intro:'Joshi Chronos is a digital inheritance project from The House of Joshi. It uses a timer to determine when a beneficiary can take control of a vault.',
    sections:[
      ['What the vault covers','Only assets deposited through the vault are included. Connecting a wallet leaves the rest of its assets outside the protocol.'],
      ['Who has control','The owner chooses a beneficiary and checks in regularly. After a successful claim or keeper finalization, the beneficiary controls withdrawals. The House wallet has no special authority over either person’s assets.'],
      ['Project status','The dashboard and contract source are available for testing. No official deployment address is configured in this release. The smart contract has not received an independent audit.']
    ],action:['How it works','/how-it-works/']
  },
  'how-it-works': {
    title:'How it works',
    intro:'The vault starts a countdown when you create it. Each confirmed heartbeat starts the full countdown again.',
    sections:[
      ['Choose a time limit','For example, with a 365-day timeout, checking in on day 300 gives you another 365 days from that check-in. Deposits alone do not reset the timer.'],
      ['Keep the vault active','While the vault is active, the owner can withdraw assets, update the beneficiary or check in. The timeout itself is fixed at creation.'],
      ['Understand the deadline','Once the block timestamp passes the deadline, the beneficiary can claim or anyone can trigger eligible upkeep. The owner can still check in until finalization. Transaction order determines which action takes effect first.'],
      ['Withdraw separately','Finalization permanently transfers withdrawal authority. The beneficiary then requests each withdrawal separately.']
    ],action:['Read the setup guide','/getting-started/']
  },
  'getting-started': {
    title:'Getting started',
    intro:'Use Sepolia and test assets only. You need a browser wallet, test ETH for network fees and a verified test deployment.',
    sections:[
      ['Connect to the correct deployment','Open the admin console, choose Sepolia and enter the deployed vault contract address. Confirm the address with the deployer and check the runtime match. Save the settings, return to the dashboard and connect your wallet.'],
      ['Initialize your test vault','Enter a different wallet as the beneficiary. Choose 1 to 36,500 whole days and an optional initial deposit. Confirm the transaction and check that the vault becomes active. Each owner can create one vault per deployment.'],
      ['Test a deposit','Use Assets & deposits on the dashboard. Tokens and NFTs can require a separate approval. Review each wallet prompt and verify the resulting vault balance.'],
      ['Practice a check-in','Send a heartbeat and wait for confirmation. Verify the new deadline. Set a separate calendar reminder well before it arrives.']
    ],action:['Check a deployment','/admin/']
  },
  beneficiaries: {
    title:'Beneficiary guide',
    intro:'To inspect a vault, you need its network, contract address and owner’s public wallet address. You never need the owner’s recovery phrase.',
    sections:[
      ['Confirm your designation','Open Vault lookup in the admin console. Check the owner, beneficiary and deadline against the information the owner shared with you.'],
      ['Claim after expiry','Connect the designated beneficiary wallet on the correct network. In the beneficiary portal, enter the owner address and select Claim expired vault once eligible. If upkeep already finalized the vault, skip this step.'],
      ['Receive assets','Keep the owner address entered. Fill in the recipient and any required amount, token address or NFT details. Submit a separate withdrawal for each asset and verify its receipt.']
    ],action:['Open beneficiary portal','/#owner']
  },
  fees: {
    title:'Fees & costs',
    intro:'The current Chronos contract collects no platform fees. The House receives no percentage of inherited assets.',
    sections:[
      ['Vault actions','Creation, deposits, check-ins and beneficiary changes have no Chronos service charge. The initial deposit is credited to the vault.'],
      ['Claims and withdrawals','The contract has no House deduction on native assets, ERC-20 tokens or NFTs. A token’s own transfer rules can affect how much arrives.'],
      ['Network and automation costs','Sending transactions requires network gas. Approvals, claims and withdrawals may each require a transaction. Check your wallet’s estimate before signing. An external keeper may require separate funding.']
    ],action:['Review supported assets','/networks/']
  },
  networks: {
    title:'Networks & assets',
    intro:'The interface supports four networks. Each network requires its own deployment and has separate balances and deadlines.',
    sections:[
      ['Sepolia · 11155111','The default testing network uses test ETH. A network appearing in the menu does not establish that a vault contract has been deployed there.'],
      ['Ethereum · 1, Base · 8453 and Polygon · 137','Ethereum and Base use ETH. Polygon uses POL. The current release is intended for test assets only. There is no cross-chain transfer feature.'],
      ['Supported asset types','The contract handles native currency, ERC-20 tokens and ERC-721 NFTs. ERC-1155, rebasing and reflection tokens are unsupported. Use explicit deposit actions so the vault can record ownership.']
    ],action:['Open the network selector','/admin/#network']
  },
  security: {
    title:'Security & risks',
    intro:'Chronos has local automated tests. An independent security audit and public testnet validation are still outstanding.',
    sections:[
      ['Check the destination','Confirm the network and contract address independently. Matching runtime code can exist at multiple addresses. Never send assets directly to the House wallet or a contract address as a vault deposit.'],
      ['Protect the timer','A missed check-in can permanently transfer control even while the owner is alive. The contract cannot determine death or verify a person’s identity.'],
      ['Review allowances','An approval can remain in effect if a later deposit fails or is cancelled. Check outstanding permissions in your wallet. The contract provides no administrator recovery function.'],
      ['Reporting concerns','Keep sensitive details, credentials and exploit instructions out of public issues. A dedicated private reporting channel has not been published.']
    ],action:['Read the contract ↗',repo+'/blob/main/contracts/JoshiChronosVault.sol']
  },
  faq: {
    title:'Frequently asked questions',
    intro:'Answers for owners and beneficiaries using the current version of Chronos.',
    sections:[
      ['Does connecting grant access to my wallet?','Connecting identifies your account. Assets enter the vault through deposit transactions. Review any separate token approval carefully.'],
      ['Can I name multiple beneficiaries?','Each vault has one beneficiary. The owner can replace that address while the vault is active.'],
      ['Does a missed heartbeat transfer everything immediately?','No. The vault must be finalized on-chain after expiry. The beneficiary then withdraws assets individually.'],
      ['Can I reopen a finalized vault?','No. Finalization is permanent, and the same owner cannot create a second vault in that deployment.'],
      ['Will Chronos remind me?','This release does not send email or SMS reminders. Schedule your own reminders and verify each check-in on-chain.']
    ],action:['Troubleshoot a problem','/support/']
  },
  support: {
    title:'Help & support',
    intro:'Start with the network and contract address. Most dashboard controls stay disabled until the selected deployment is verified.',
    sections:[
      ['Wallet offline','Open the dashboard in a browser with an injected wallet. Unlock it, allow the connection and select the same network in both places.'],
      ['Contract mismatch','Check that you entered the vault address rather than a wallet address. If the code differs, stop and confirm the exact build with the deployer. For an RPC error, refresh the console and check the latest block.'],
      ['Transaction pending','Look up the transaction hash in the network explorer before retrying. For a failed deposit, check whether a previous approval succeeded.'],
      ['Report a dashboard bug','GitHub Issues is public. Include your browser, network and steps to reproduce. Remove identifying details and wallet information from screenshots. Never post private keys, recovery phrases or security-sensitive findings.']
    ],action:['Open GitHub Issues ↗',repo+'/issues']
  },
  privacy: {
    title:'Privacy notice',
    intro:'This notice describes the data used by the current dashboard, wallet connection and public blockchain queries.',
    sections:[
      ['In your browser','Saving a deployment stores its network and contract address in local storage. Wallet software can remember connection preferences. Clear site data to remove local settings and manage permissions in your wallet.'],
      ['Network requests','The hosting provider receives web requests. Blockchain RPC providers receive queries such as contract and owner addresses and may see your IP address. Looking up a vault can send a query even without a connected wallet.'],
      ['Public records','Transactions can expose wallet addresses, beneficiaries, activity times and amounts. Clearing browser data cannot erase blockchain history.'],
      ['External services','Wallet providers, explorers and GitHub operate under their own privacy practices. Avoid including personal or financial details in public support reports.']
    ],action:['Review security risks','/security/']
  },
  terms: {
    title:'Terms of use',
    intro:'Chronos is experimental software for testing a digital asset vault. Use this release with test assets only.',
    sections:[
      ['Using the dashboard','Only connect wallets you are authorized to use. Review the network, recipient, amounts, permissions and wallet prompts before confirming a transaction.'],
      ['Your responsibilities','Keep access to your wallet, check your beneficiary address and monitor the deadline. The House cannot recover lost keys, reverse a finalized claim or restore assets sent to an incorrect address.'],
      ['Availability','Wallet services, network access, automation and the interface may be interrupted. The contract timer continues on-chain even if the dashboard is unavailable.'],
      ['Estate planning','The protocol enforces wallet and timing rules. It does not establish legal inheritance rights or replace a will. Consult a qualified adviser about your circumstances.']
    ],action:['Read the privacy notice','/privacy/']
  }
} satisfies Record<string,Guide>
