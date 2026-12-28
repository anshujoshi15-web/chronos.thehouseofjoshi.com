// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {IERC1155} from "@openzeppelin/contracts/token/ERC1155/IERC1155.sol";
import {IERC1155Receiver} from "@openzeppelin/contracts/token/ERC1155/IERC1155Receiver.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {IERC165} from "@openzeppelin/contracts/utils/introspection/IERC165.sol";

/// @title JoshiChronosVault
/// @notice Ownerless dead-man's-switch inheritance vault. No admin, no pause,
/// no upgrade, no sweep of tracked assets. The House earns only the disclosed
/// fees below; check-ins, deposits, beneficiary changes and owner withdrawals
/// are free of platform fees forever.
/// @dev Fees (transparent, in code): creation fee and per-NFT/ERC1155
/// inheritance fee are immutable constructor parameters (chain-adjusted at
/// deployment, e.g. 0.001 ETH on Ethereum/Base/Sepolia). Inheritance fee on
/// native/ERC20 withdrawals is 50 bps (0.5%), rounded UP so dust-splitting
/// cannot dodge it. Fee recipient is immutable: ownerless means nobody can
/// rotate it, including the House. If a fee transfer fails it accrues for
/// the fee recipient instead of bricking the user's transaction.
/// @dev This contract transfers assets; it is not a will or trust and does
/// not determine legal title or taxes. Pair it with estate documents.
contract JoshiChronosVault is ReentrancyGuard, IERC721Receiver, IERC1155Receiver, EIP712 {
    using SafeERC20 for IERC20;

    // ---------------- constants ----------------
    uint256 public constant INHERITANCE_FEE_BPS = 50; // 0.5%
    uint256 public constant BPS_DENOMINATOR = 10_000;
    uint256 public constant MIN_TIMEOUT = 30 days;
    uint256 public constant MAX_TIMEOUT = 36_500 days; // 100 years
    uint256 public constant MIN_GRACE = 7 days;
    uint256 public constant MAX_GRACE = 180 days;
    uint256 public constant CONFIG_TIMELOCK = 7 days;
    uint256 public constant BACKUP_RECOVERY_DELAY = 365 days;
    uint256 public constant MAX_BENEFICIARIES = 10;
    address public constant BURN = 0x000000000000000000000000000000000000dEaD;
    bytes32 private constant CHECKIN_TYPEHASH =
        keccak256("CheckIn(uint256 vaultId,address owner,uint256 nonce,uint256 deadline)");

    address public immutable feeRecipient;
    uint256 public immutable creationFee;
    uint256 public immutable nftInheritanceFee;

    // ---------------- types ----------------
    enum State { Active, ClaimPending, Claimed, Closed }

    struct Beneficiary {
        address account;
        address backup; // contingent: may act if primary has not, 365d after claim
        uint16 shareBps;
        bool accepted; // beneficiary proved control of the address
    }

    struct Vault {
        address owner;
        uint64 lastCheckIn;
        uint64 timeout;
        uint64 grace;
        uint64 claimInitiatedAt;
        uint64 finalizedAt;
        State state;
        uint256 nativeBalance;
    }

    struct NFTRef { address collection; uint256 tokenId; }
    struct ERC1155Ref { address collection; uint256 tokenId; }

    struct NFTRecord {
        uint256 vaultId;
        uint256 beneficiaryIndex;
        bool tracked;
    }

    struct PendingConfig {
        uint64 timeout;
        uint64 grace;
        uint64 executeAfter;
        bool exists;
    }

    // ---------------- storage ----------------
    uint256 public nextVaultId = 1;
    mapping(uint256 => Vault) public vaults;
    mapping(address => uint256[]) private _ownerVaults;
    mapping(uint256 => Beneficiary[]) private _beneficiaries;
    mapping(uint256 => Beneficiary[]) private _pendingBeneficiaries;
    mapping(uint256 => uint64) public pendingBeneficiariesExecuteAfter;
    mapping(uint256 => PendingConfig) public pendingConfig;
    mapping(uint256 => mapping(address => bool)) public heartbeatDelegates;
    mapping(uint256 => uint256) public heartbeatNonce;

    mapping(uint256 => mapping(address => uint256)) public tokenBalances;
    mapping(uint256 => address[]) private _tokens;
    mapping(uint256 => mapping(address => uint256)) private _tokenIndex; // +1

    mapping(uint256 => NFTRef[]) private _nfts;
    mapping(uint256 => mapping(address => mapping(uint256 => uint256))) private _nftIndex; // +1
    mapping(address => mapping(uint256 => NFTRecord)) public nftRecords;

    mapping(uint256 => mapping(address => mapping(uint256 => uint256))) public erc1155Balances;
    mapping(uint256 => ERC1155Ref[]) private _erc1155s;
    mapping(uint256 => mapping(address => mapping(uint256 => uint256))) private _erc1155Index; // +1

    // Claim snapshots + per-beneficiary gross withdrawals (fungibles).
    mapping(uint256 => uint256) private _snapshotNative;
    mapping(uint256 => bool) private _snapshotNativeTaken;
    mapping(uint256 => mapping(uint256 => uint256)) private _nativeWithdrawn; // vault=>idx
    mapping(uint256 => mapping(address => uint256)) private _snapshotToken;
    mapping(uint256 => mapping(address => bool)) private _snapshotTokenTaken;
    mapping(uint256 => mapping(address => mapping(uint256 => uint256))) private _tokenWithdrawn;
    mapping(uint256 => mapping(address => mapping(uint256 => uint256))) private _snapshot1155;
    mapping(uint256 => mapping(address => mapping(uint256 => bool))) private _snapshot1155Taken;
    mapping(uint256 => mapping(address => mapping(uint256 => mapping(uint256 => uint256)))) private _erc1155Withdrawn;
    uint256 public totalNativeLiabilities;
    mapping(address => uint256) public totalTokenLiabilities;
    uint256 public accruedFees;
    mapping(address => uint256) public accruedTokenFees;

    // Deposit handshakes: only the exact expected transfer may enter.
    address private _expectedCollection;
    address private _expectedFrom;
    uint256 private _expectedId;
    bytes32 private _expectedBatchHash;

    // ---------------- events ----------------
    event VaultCreated(uint256 indexed vaultId, address indexed owner, uint256 timeout, uint256 grace, uint256 creationFeePaid, uint256 initialDeposit);
    event CheckedIn(uint256 indexed vaultId, address indexed by, uint256 timestamp);
    event ClaimInitiated(uint256 indexed vaultId, address indexed by, uint256 finalizeAfter);
    event ClaimCancelled(uint256 indexed vaultId);
    event InheritanceClaimed(uint256 indexed vaultId, uint256 finalizedAt);
    event VaultClosed(uint256 indexed vaultId);
    event BeneficiariesProposed(uint256 indexed vaultId, uint256 executeAfter);
    event BeneficiariesUpdated(uint256 indexed vaultId);
    event BeneficiaryAccepted(uint256 indexed vaultId, uint256 index, address account);
    event BeneficiaryRotated(uint256 indexed vaultId, uint256 index, address oldAccount, address newAccount);
    event BackupRotated(uint256 indexed vaultId, uint256 index, address oldBackup, address newBackup);
    event ConfigProposed(uint256 indexed vaultId, uint256 timeout, uint256 grace, uint256 executeAfter);
    event ConfigUpdated(uint256 indexed vaultId, uint256 timeout, uint256 grace);
    event DelegateUpdated(uint256 indexed vaultId, address indexed delegate, bool enabled);
    event Deposited(uint256 indexed vaultId, address indexed asset, uint256 amountOrId);
    event Withdrawn(uint256 indexed vaultId, address indexed asset, uint256 grossAmountOrId, uint256 fee, address recipient, bool inheritance);
    event FeePaid(uint256 indexed vaultId, address indexed asset, uint256 amount, bytes32 kind);
    event FeeAccrued(uint256 indexed vaultId, uint256 amount);
    event AccruedFeesWithdrawn(address indexed to, uint256 amount);
    event TokenFeeAccrued(uint256 indexed vaultId, address indexed token, uint256 amount);
    event SurplusBurned(address indexed asset, uint256 amount);

    // ---------------- errors ----------------
    error InvalidBeneficiaries();
    error InvalidTimeout();
    error InvalidGrace();
    error InsufficientCreationFee();
    error UnknownVault();
    error NotOwner();
    error NotAuthorized();
    error VaultNotActive();
    error VaultNotClaimed();
    error TimeoutNotElapsed();
    error GraceNotElapsed();
    error InvalidAmount();
    error AmountTooSmallForFee();
    error InsufficientBalance();
    error InsufficientEntitlement();
    error InvalidRecipient();
    error InvalidDeposit();
    error TimelockNotElapsed();
    error NoPendingChange();
    error VaultNotEmpty();
    error InvalidSignature();
    error SignatureExpired();
    error FeeNotCovered();

    constructor(address _feeRecipient, uint256 _creationFee, uint256 _nftInheritanceFee)
        EIP712("JoshiChronosVault", "1")
    {
        require(_feeRecipient != address(0), "fee recipient zero");
        feeRecipient = _feeRecipient;
        creationFee = _creationFee;
        nftInheritanceFee = _nftInheritanceFee;
    }

    // ---------------- creation ----------------
    /// @notice Create a vault. msg.value above creationFee is the initial
    /// native deposit. Multiple vaults per owner are allowed (different
    /// timeouts/beneficiaries per asset group), each paying the creation fee.
    function createVault(Beneficiary[] calldata beneficiaries, uint256 timeout, uint256 grace)
        external payable nonReentrant returns (uint256 vaultId)
    {
        if (timeout < MIN_TIMEOUT || timeout > MAX_TIMEOUT) revert InvalidTimeout();
        if (grace < MIN_GRACE || grace > MAX_GRACE) revert InvalidGrace();
        if (msg.value < creationFee) revert InsufficientCreationFee();
        _validateBeneficiaries(msg.sender, beneficiaries);
        vaultId = nextVaultId++;
        uint256 initial = msg.value - creationFee;
        vaults[vaultId] = Vault({
            owner: msg.sender,
            lastCheckIn: uint64(block.timestamp),
            timeout: uint64(timeout),
            grace: uint64(grace),
            claimInitiatedAt: 0,
            finalizedAt: 0,
            state: State.Active,
            nativeBalance: initial
        });
        for (uint256 i = 0; i < beneficiaries.length; i++) {
            Beneficiary memory b = beneficiaries[i];
            b.accepted = false; // acceptance must be proven, never asserted
            _beneficiaries[vaultId].push(b);
        }
        _ownerVaults[msg.sender].push(vaultId);
        totalNativeLiabilities += initial;
        emit VaultCreated(vaultId, msg.sender, timeout, grace, creationFee, initial);
        if (initial > 0) emit Deposited(vaultId, address(0), initial);
        _payFee(vaultId, address(0), creationFee, "creation");
    }

    function _validateBeneficiaries(address owner, Beneficiary[] calldata list) private pure {
        if (list.length == 0 || list.length > MAX_BENEFICIARIES) revert InvalidBeneficiaries();
        uint256 total;
        for (uint256 i = 0; i < list.length; i++) {
            Beneficiary calldata b = list[i];
            if (b.account == address(0) || b.account == owner || b.shareBps == 0) revert InvalidBeneficiaries();
            if (b.backup == owner || b.backup == b.account) revert InvalidBeneficiaries();
            total += b.shareBps;
            for (uint256 j = i + 1; j < list.length; j++) {
                if (list[j].account == b.account) revert InvalidBeneficiaries();
                if (b.backup != address(0) && list[j].account == b.backup) revert InvalidBeneficiaries();
                if (list[j].backup != address(0) && list[j].backup == b.account) revert InvalidBeneficiaries();
            }
        }
        if (total != BPS_DENOMINATOR) revert InvalidBeneficiaries();
    }
    // ---------------- heartbeat ----------------
    function checkIn(uint256 vaultId) external {
        Vault storage v = _vault(vaultId);
        if (msg.sender != v.owner && !heartbeatDelegates[vaultId][msg.sender]) revert NotAuthorized();
        _touch(vaultId, v);
        emit CheckedIn(vaultId, msg.sender, block.timestamp);
    }

    /// @notice Relayed signed heartbeat: owner signs off-chain (phone, hospital),
    /// anyone submits. Delegate-free, nonce-protected.
    /// @notice EIP-712 digest for a signed heartbeat; wallets/frontends sign this.
    function checkInDigest(uint256 vaultId, uint256 deadline) public view returns (bytes32) {
        Vault storage v = _vault(vaultId);
        bytes32 structHash = keccak256(abi.encode(CHECKIN_TYPEHASH, vaultId, v.owner, heartbeatNonce[vaultId], deadline));
        return _hashTypedDataV4(structHash);
    }

    function checkInWithSignature(uint256 vaultId, uint256 deadline, bytes calldata signature) external {
        Vault storage v = _vault(vaultId);
        if (block.timestamp > deadline) revert SignatureExpired();
        address signer = ECDSA.recover(checkInDigest(vaultId, deadline), signature);
        if (signer != v.owner) revert InvalidSignature();
        heartbeatNonce[vaultId]++;
        _touch(vaultId, v);
        emit CheckedIn(vaultId, v.owner, block.timestamp);
    }

    function setHeartbeatDelegate(uint256 vaultId, address delegate, bool enabled) external {
        Vault storage v = _vault(vaultId);
        if (msg.sender != v.owner) revert NotOwner();
        if (delegate == address(0) || delegate == v.owner) revert InvalidRecipient();
        heartbeatDelegates[vaultId][delegate] = enabled;
        _touch(vaultId, v);
        emit DelegateUpdated(vaultId, delegate, enabled);
    }

    /// @dev Any owner action is proof of life: reset clock, cancel pending claim.
    function _touch(uint256 vaultId, Vault storage v) private {
        if (v.state == State.Claimed || v.state == State.Closed) revert VaultNotActive();
        if (v.state == State.ClaimPending) {
            v.state = State.Active;
            v.claimInitiatedAt = 0;
            emit ClaimCancelled(vaultId);
        }
        v.lastCheckIn = uint64(block.timestamp);
    }

    // ---------------- beneficiary / config changes ----------------
    /// @notice Beneficiary changes are timelocked 7 days so a compromised
    /// owner key cannot instantly reroute an inheritance. Owner may cancel.
    function proposeBeneficiaries(uint256 vaultId, Beneficiary[] calldata list) external {
        Vault storage v = _vault(vaultId);
        if (msg.sender != v.owner) revert NotOwner();
        _validateBeneficiaries(v.owner, list);
        delete _pendingBeneficiaries[vaultId];
        for (uint256 i = 0; i < list.length; i++) {
            Beneficiary memory b = list[i];
            b.accepted = false;
            _pendingBeneficiaries[vaultId].push(b);
        }
        uint64 executeAfter = uint64(block.timestamp + CONFIG_TIMELOCK);
        pendingBeneficiariesExecuteAfter[vaultId] = executeAfter;
        _touch(vaultId, v);
        emit BeneficiariesProposed(vaultId, executeAfter);
    }
    function executeBeneficiaries(uint256 vaultId) external {
        Vault storage v = _vault(vaultId);
        if (v.state != State.Active) revert VaultNotActive();
        uint64 executeAfter = pendingBeneficiariesExecuteAfter[vaultId];
        if (executeAfter == 0) revert NoPendingChange();
        if (block.timestamp < executeAfter) revert TimelockNotElapsed();
        delete _beneficiaries[vaultId];
        Beneficiary[] storage pending = _pendingBeneficiaries[vaultId];
        for (uint256 i = 0; i < pending.length; i++) _beneficiaries[vaultId].push(pending[i]);
        delete _pendingBeneficiaries[vaultId];
        pendingBeneficiariesExecuteAfter[vaultId] = 0;
        emit BeneficiariesUpdated(vaultId);
    }

    function cancelPendingBeneficiaries(uint256 vaultId) external {
        Vault storage v = _vault(vaultId);
        if (msg.sender != v.owner) revert NotOwner();
        delete _pendingBeneficiaries[vaultId];
        pendingBeneficiariesExecuteAfter[vaultId] = 0;
        _touch(vaultId, v);
    }

    /// @notice Increasing timeout/grace is immediate (safer). Decreasing
    /// either is timelocked 7 days (compromised-key protection).
    function updateConfig(uint256 vaultId, uint256 timeout, uint256 grace) external {
        Vault storage v = _vault(vaultId);
        if (msg.sender != v.owner) revert NotOwner();
        if (timeout < MIN_TIMEOUT || timeout > MAX_TIMEOUT) revert InvalidTimeout();
        if (grace < MIN_GRACE || grace > MAX_GRACE) revert InvalidGrace();
        _touch(vaultId, v);
        if (timeout >= v.timeout && grace >= v.grace) {
            v.timeout = uint64(timeout);
            v.grace = uint64(grace);
            delete pendingConfig[vaultId];
            emit ConfigUpdated(vaultId, timeout, grace);
        } else {
            uint64 executeAfter = uint64(block.timestamp + CONFIG_TIMELOCK);
            pendingConfig[vaultId] = PendingConfig(uint64(timeout), uint64(grace), executeAfter, true);
            emit ConfigProposed(vaultId, timeout, grace, executeAfter);
        }
    }

    function executeConfig(uint256 vaultId) external {
        Vault storage v = _vault(vaultId);
        if (v.state != State.Active) revert VaultNotActive();
        PendingConfig memory p = pendingConfig[vaultId];
        if (!p.exists) revert NoPendingChange();
        if (block.timestamp < p.executeAfter) revert TimelockNotElapsed();
        v.timeout = p.timeout;
        v.grace = p.grace;
        delete pendingConfig[vaultId];
        emit ConfigUpdated(vaultId, p.timeout, p.grace);
    }
    function cancelPendingConfig(uint256 vaultId) external {
        Vault storage v = _vault(vaultId);
        if (msg.sender != v.owner) revert NotOwner();
        delete pendingConfig[vaultId];
        _touch(vaultId, v);
    }

    /// @notice Beneficiary proves control of their address. Recommended at
    /// setup and periodically; never required, so it cannot brick a claim.
    function acceptBeneficiary(uint256 vaultId, uint256 index) external {
        Beneficiary storage b = _beneficiary(vaultId, index);
        if (msg.sender != b.account) revert NotAuthorized();
        b.accepted = true;
        emit BeneficiaryAccepted(vaultId, index, msg.sender);
    }

    /// @notice Beneficiary rotates to a fresh address (key hygiene). A caller
    /// holding the old key could already withdraw after claim, so this adds
    /// no new power; before claim it only redirects their own share.
    function rotateBeneficiary(uint256 vaultId, uint256 index, address newAccount) external {
        Vault storage v = _vault(vaultId);
        Beneficiary storage b = _beneficiary(vaultId, index);
        if (msg.sender != b.account) revert NotAuthorized();
        if (newAccount == address(0) || newAccount == v.owner) revert InvalidRecipient();
        Beneficiary[] storage list = _beneficiaries[vaultId];
        for (uint256 i = 0; i < list.length; i++) {
            if (list[i].account == newAccount || list[i].backup == newAccount) revert InvalidRecipient();
        }
        address old = b.account;
        b.account = newAccount;
        b.accepted = false;
        emit BeneficiaryRotated(vaultId, index, old, newAccount);
    }

    function rotateBackup(uint256 vaultId, uint256 index, address newBackup) external {
        Vault storage v = _vault(vaultId);
        Beneficiary storage b = _beneficiary(vaultId, index);
        if (msg.sender != b.backup || b.backup == address(0)) revert NotAuthorized();
        if (newBackup == address(0) || newBackup == v.owner || newBackup == b.account) revert InvalidRecipient();
        address old = b.backup;
        b.backup = newBackup;
        emit BackupRotated(vaultId, index, old, newBackup);
    }

    // ---------------- deposits (owner only, free) ----------------
    function depositNative(uint256 vaultId) external payable nonReentrant {
        Vault storage v = _onlyOwnerActive(vaultId);
        if (msg.value == 0) revert InvalidAmount();
        v.nativeBalance += msg.value;
        totalNativeLiabilities += msg.value;
        _touch(vaultId, v);
        emit Deposited(vaultId, address(0), msg.value);
    }
    function depositToken(uint256 vaultId, address token, uint256 amount) external nonReentrant {
        Vault storage v = _onlyOwnerActive(vaultId);
        if (token.code.length == 0 || amount == 0) revert InvalidDeposit();
        uint256 beforeBalance = IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        uint256 received = IERC20(token).balanceOf(address(this)) - beforeBalance;
        if (received == 0) revert InvalidDeposit();
        if (tokenBalances[vaultId][token] == 0 && _tokenIndex[vaultId][token] == 0) {
            _tokens[vaultId].push(token);
            _tokenIndex[vaultId][token] = _tokens[vaultId].length;
        }
        tokenBalances[vaultId][token] += received;
        totalTokenLiabilities[token] += received;
        _touch(vaultId, v);
        emit Deposited(vaultId, token, received);
    }

    /// @param beneficiaryIndex designated recipient of this indivisible NFT.
    function depositNFT(uint256 vaultId, address collection, uint256 tokenId, uint256 beneficiaryIndex)
        external nonReentrant
    {
        Vault storage v = _onlyOwnerActive(vaultId);
        if (collection.code.length == 0 || nftRecords[collection][tokenId].tracked) revert InvalidDeposit();
        if (beneficiaryIndex >= _beneficiaries[vaultId].length) revert InvalidBeneficiaries();
        _expectedCollection = collection;
        _expectedFrom = msg.sender;
        _expectedId = tokenId;
        IERC721(collection).safeTransferFrom(msg.sender, address(this), tokenId);
        if (_expectedCollection != address(0) || IERC721(collection).ownerOf(tokenId) != address(this)) {
            revert InvalidDeposit();
        }
        nftRecords[collection][tokenId] = NFTRecord(vaultId, beneficiaryIndex, true);
        _nfts[vaultId].push(NFTRef(collection, tokenId));
        _nftIndex[vaultId][collection][tokenId] = _nfts[vaultId].length;
        _touch(vaultId, v);
        emit Deposited(vaultId, collection, tokenId);
    }

    function depositERC1155(uint256 vaultId, address collection, uint256 tokenId, uint256 amount)
        external nonReentrant
    {
        Vault storage v = _onlyOwnerActive(vaultId);
        if (collection.code.length == 0 || amount == 0) revert InvalidDeposit();
        _expectedCollection = collection;
        _expectedFrom = msg.sender;
        _expectedId = tokenId;
        IERC1155(collection).safeTransferFrom(msg.sender, address(this), tokenId, amount, "");
        if (_expectedCollection != address(0)) revert InvalidDeposit();
        _credit1155(vaultId, collection, tokenId, amount);
        _touch(vaultId, v);
        emit Deposited(vaultId, collection, amount);
    }

    function depositERC1155Batch(
        uint256 vaultId, address collection, uint256[] calldata ids, uint256[] calldata amounts
    ) external nonReentrant {
        Vault storage v = _onlyOwnerActive(vaultId);
        if (collection.code.length == 0 || ids.length == 0 || ids.length != amounts.length) revert InvalidDeposit();
        _expectedCollection = collection;
        _expectedFrom = msg.sender;
        _expectedBatchHash = keccak256(abi.encode(ids, amounts));
        IERC1155(collection).safeBatchTransferFrom(msg.sender, address(this), ids, amounts, "");
        if (_expectedCollection != address(0)) revert InvalidDeposit();
        for (uint256 i = 0; i < ids.length; i++) {
            if (amounts[i] == 0) revert InvalidDeposit();
            _credit1155(vaultId, collection, ids[i], amounts[i]);
        }
        _touch(vaultId, v);
        emit Deposited(vaultId, collection, ids.length);
    }

    function _credit1155(uint256 vaultId, address collection, uint256 tokenId, uint256 amount) private {
        if (erc1155Balances[vaultId][collection][tokenId] == 0 && _erc1155Index[vaultId][collection][tokenId] == 0) {
            _erc1155s[vaultId].push(ERC1155Ref(collection, tokenId));
            _erc1155Index[vaultId][collection][tokenId] = _erc1155s[vaultId].length;
        }
        erc1155Balances[vaultId][collection][tokenId] += amount;
    }

    // ---------------- claim lifecycle ----------------
    function isExpired(uint256 vaultId) public view returns (bool) {
        Vault storage v = vaults[vaultId];
        return v.state == State.Active && block.timestamp > uint256(v.lastCheckIn) + v.timeout;
    }

    /// @notice Anyone may initiate after timeout (keeper/beneficiary/family).
    /// Initiation only starts the grace window; owner check-in cancels.
    function initiateClaim(uint256 vaultId) public {
        Vault storage v = _vault(vaultId);
        if (!isExpired(vaultId)) revert TimeoutNotElapsed();
        v.state = State.ClaimPending;
        v.claimInitiatedAt = uint64(block.timestamp);
        emit ClaimInitiated(vaultId, msg.sender, block.timestamp + v.grace);
    }

    function finalizeClaim(uint256 vaultId) public {
        Vault storage v = _vault(vaultId);
        if (v.state != State.ClaimPending) revert VaultNotActive();
        if (block.timestamp <= uint256(v.claimInitiatedAt) + v.grace) revert GraceNotElapsed();
        v.state = State.Claimed;
        v.finalizedAt = uint64(block.timestamp);
        emit InheritanceClaimed(vaultId, block.timestamp);
    }

    /// @notice Chainlink-Automation-compatible, permissionless, cannot redirect.
    function checkUpkeep(bytes calldata data) external view returns (bool upkeepNeeded, bytes memory performData) {
        uint256 vaultId = abi.decode(data, (uint256));
        Vault storage v = vaults[vaultId];
        upkeepNeeded = isExpired(vaultId)
            || (v.state == State.ClaimPending && block.timestamp > uint256(v.claimInitiatedAt) + v.grace);
        return (upkeepNeeded, abi.encode(vaultId));
    }

    function performUpkeep(bytes calldata data) external {
        uint256 vaultId = abi.decode(data, (uint256));
        Vault storage v = _vault(vaultId);
        if (v.state == State.ClaimPending) finalizeClaim(vaultId);
        else initiateClaim(vaultId);
    }

    function closeVault(uint256 vaultId) external {
        Vault storage v = _vault(vaultId);
        if (msg.sender != v.owner) revert NotOwner();
        if (v.state != State.Active) revert VaultNotActive();
        if (v.nativeBalance != 0 || _tokens[vaultId].length != 0 || _nfts[vaultId].length != 0
            || _erc1155s[vaultId].length != 0) revert VaultNotEmpty();
        v.state = State.Closed;
        emit VaultClosed(vaultId);
    }

    // ---------------- withdrawals ----------------
    function withdrawNative(uint256 vaultId, uint256 amount, address payable recipient) external nonReentrant {
        Vault storage v = _vault(vaultId);
        if (recipient == address(0) || recipient == address(this) || amount == 0) revert InvalidAmount();
        uint256 fee;
        bool inheritance;
        if (v.state == State.Claimed) {
            inheritance = true;
            uint256 idx = _callerBeneficiaryIndex(vaultId, v);
            _snapshotNativeIfNeeded(vaultId, v);
            if (amount > _entitlement(_snapshotNative[vaultId], vaultId, idx) - _nativeWithdrawn[vaultId][idx]) {
                revert InsufficientEntitlement();
            }
            fee = _inheritanceFee(amount);
            _nativeWithdrawn[vaultId][idx] += amount;
        } else {
            if (msg.sender != v.owner) revert NotAuthorized();
            if (amount > v.nativeBalance) revert InsufficientBalance();
            _touch(vaultId, v);
        }
        v.nativeBalance -= amount;
        totalNativeLiabilities -= amount;
        emit Withdrawn(vaultId, address(0), amount, fee, recipient, inheritance);
        (bool ok, ) = recipient.call{value: amount - fee}("");
        require(ok, "native transfer failed");
        if (fee > 0) _payFee(vaultId, address(0), fee, "inheritance");
    }

    function withdrawToken(uint256 vaultId, address token, uint256 amount, address recipient) external nonReentrant {
        Vault storage v = _vault(vaultId);
        if (recipient == address(0) || recipient == address(this) || amount == 0) revert InvalidAmount();
        uint256 fee;
        bool inheritance;
        if (v.state == State.Claimed) {
            inheritance = true;
            uint256 idx = _callerBeneficiaryIndex(vaultId, v);
            _snapshotTokenIfNeeded(vaultId, token);
            if (amount > _entitlement(_snapshotToken[vaultId][token], vaultId, idx)
                - _tokenWithdrawn[vaultId][token][idx]) revert InsufficientEntitlement();
            fee = _inheritanceFee(amount);
            _tokenWithdrawn[vaultId][token][idx] += amount;
        } else {
            if (msg.sender != v.owner) revert NotAuthorized();
            if (amount > tokenBalances[vaultId][token]) revert InsufficientBalance();
            _touch(vaultId, v);
        }
        tokenBalances[vaultId][token] -= amount;
        totalTokenLiabilities[token] -= amount;
        if (tokenBalances[vaultId][token] == 0) _removeToken(vaultId, token);
        emit Withdrawn(vaultId, token, amount, fee, recipient, inheritance);
        // Fee-on-transfer tokens tax each leg; gross accounting above is exact,
        // net received by each party is whatever the token delivers.
        IERC20(token).safeTransfer(recipient, amount - fee);
        if (fee > 0) {
            // A blacklisted/paused fee recipient must not brick inheritance:
            // failed fee legs accrue for later collection by the fee recipient.
            try IERC20(token).transfer(feeRecipient, fee) returns (bool ok) {
                if (ok) {
                     emit FeePaid(vaultId, token, fee, "inheritance");
                } else {
                     accruedTokenFees[token] += fee;
                     totalTokenLiabilities[token] += fee;
                     emit TokenFeeAccrued(vaultId, token, fee);
                }
            } catch {
                accruedTokenFees[token] += fee;
                totalTokenLiabilities[token] += fee;
                emit TokenFeeAccrued(vaultId, token, fee);
            }
        }
    }

    /// @notice NFT inheritance fee is fixed per NFT (nftInheritanceFee), paid
    /// either from msg.value (anyone may fund it; excess refunded) or from the
    /// beneficiary's native entitlement. Owner withdrawal is free.
    function withdrawNFT(
        uint256 vaultId, address collection, uint256 tokenId, address recipient, bool payFeeFromNativeEntitlement
    ) external payable nonReentrant {
        Vault storage v = _vault(vaultId);
        if (recipient == address(0) || recipient == address(this)) revert InvalidRecipient();
        NFTRecord memory rec = nftRecords[collection][tokenId];
        if (!rec.tracked || rec.vaultId != vaultId) revert InvalidDeposit();
        bool inheritance = v.state == State.Claimed;
        uint256 fee;
        if (inheritance) {
            uint256 idx = _callerBeneficiaryIndex(vaultId, v);
            if (idx != rec.beneficiaryIndex) revert NotAuthorized();
            fee = nftInheritanceFee;
            _collectFixedFee(vaultId, v, idx, fee, payFeeFromNativeEntitlement);
        } else {
            if (msg.sender != v.owner) revert NotAuthorized();
            _touch(vaultId, v);
            if (msg.value > 0) _refund(msg.value);
        }
        delete nftRecords[collection][tokenId];
        _removeNFT(vaultId, collection, tokenId);
        emit Withdrawn(vaultId, collection, tokenId, fee, recipient, inheritance);
        IERC721(collection).safeTransferFrom(address(this), recipient, tokenId);
    }

    /// @notice ERC1155 amounts split by beneficiary shares; inheritance fee is
    /// the fixed per-withdrawal fee (a % fee would confiscate single units).
    function withdrawERC1155(
        uint256 vaultId, address collection, uint256 tokenId, uint256 amount,
        address recipient, bool payFeeFromNativeEntitlement
    ) external payable nonReentrant {
        Vault storage v = _vault(vaultId);
        if (recipient == address(0) || recipient == address(this) || amount == 0) revert InvalidAmount();
        bool inheritance = v.state == State.Claimed;
        uint256 fee;
        if (inheritance) {
            uint256 idx = _callerBeneficiaryIndex(vaultId, v);
            _snapshot1155IfNeeded(vaultId, collection, tokenId);
            if (amount > _entitlement(_snapshot1155[vaultId][collection][tokenId], vaultId, idx)
                - _erc1155Withdrawn[vaultId][collection][tokenId][idx]) revert InsufficientEntitlement();
            _erc1155Withdrawn[vaultId][collection][tokenId][idx] += amount;
            fee = nftInheritanceFee;
            _collectFixedFee(vaultId, v, idx, fee, payFeeFromNativeEntitlement);
        } else {
            if (msg.sender != v.owner) revert NotAuthorized();
            if (amount > erc1155Balances[vaultId][collection][tokenId]) revert InsufficientBalance();
            _touch(vaultId, v);
            if (msg.value > 0) _refund(msg.value);
        }
        erc1155Balances[vaultId][collection][tokenId] -= amount;
        if (erc1155Balances[vaultId][collection][tokenId] == 0) _remove1155(vaultId, collection, tokenId);
        emit Withdrawn(vaultId, collection, amount, fee, recipient, inheritance);
        _expectedCollection = collection; // allow our own outbound hook check below
        _expectedFrom = address(this);
        _expectedId = tokenId;
        IERC1155(collection).safeTransferFrom(address(this), recipient, tokenId, amount, "");
        _expectedCollection = address(0);
        _expectedFrom = address(0);
        _expectedId = 0;
    }

    function _collectFixedFee(uint256 vaultId, Vault storage v, uint256 idx, uint256 fee, bool fromEntitlement) private {
        if (fee == 0) {
            if (msg.value > 0) _refund(msg.value);
            return;
        }
        if (fromEntitlement) {
            _snapshotNativeIfNeeded(vaultId, v);
            if (fee > _entitlement(_snapshotNative[vaultId], vaultId, idx) - _nativeWithdrawn[vaultId][idx]) {
                revert FeeNotCovered();
            }
            _nativeWithdrawn[vaultId][idx] += fee;
            v.nativeBalance -= fee;
            totalNativeLiabilities -= fee;
            if (msg.value > 0) _refund(msg.value);
            _payFee(vaultId, address(0), fee, "nft-inheritance");
        } else {
            if (msg.value < fee) revert FeeNotCovered();
            uint256 excess = msg.value - fee;
            _payFee(vaultId, address(0), fee, "nft-inheritance");
            if (excess > 0) _refund(excess);
        }
    }

    function _refund(uint256 amount) private {
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok, "refund failed");
    }

    function _inheritanceFee(uint256 amount) private pure returns (uint256) {
        uint256 fee = (amount * INHERITANCE_FEE_BPS + BPS_DENOMINATOR - 1) / BPS_DENOMINATOR; // ceil
        if (fee >= amount) revert AmountTooSmallForFee();
        return fee;
    }

    function _payFee(uint256 vaultId, address asset, uint256 amount, bytes32 kind) private {
        if (amount == 0) return;
        (bool ok, ) = feeRecipient.call{value: amount}("");
        if (ok) {
            emit FeePaid(vaultId, asset, amount, kind);
        } else {
            accruedFees += amount; // never brick a user tx on fee delivery
            emit FeeAccrued(vaultId, amount);
        }
    }

    function withdrawAccruedFees() external nonReentrant {
        if (msg.sender != feeRecipient) revert NotAuthorized();
        uint256 amount = accruedFees;
        if (amount == 0) revert InvalidAmount();
        accruedFees = 0;
        (bool ok, ) = feeRecipient.call{value: amount}("");
        require(ok, "fee transfer failed");
        emit AccruedFeesWithdrawn(feeRecipient, amount);
    }

    function withdrawAccruedTokenFees(address token) external nonReentrant {
        if (msg.sender != feeRecipient) revert NotAuthorized();
        uint256 amount = accruedTokenFees[token];
        if (amount == 0) revert InvalidAmount();
        accruedTokenFees[token] = 0;
        totalTokenLiabilities[token] -= amount;
        IERC20(token).safeTransfer(feeRecipient, amount);
        emit AccruedFeesWithdrawn(feeRecipient, amount);
    }

    // ---------------- surplus (force-sent / direct-sent, untracked) ----------------
    /// @notice ETH forced in (selfdestruct/coinbase) or sent directly is not
    /// tracked to any vault. Surplus above all liabilities + accrued fees may
    /// be burned by anyone; the House does not profit from accidents.
    function burnNativeSurplus() external nonReentrant {
        uint256 liabilities = totalNativeLiabilities + accruedFees;
        if (address(this).balance <= liabilities) revert InvalidAmount();
        uint256 surplus = address(this).balance - liabilities;
        emit SurplusBurned(address(0), surplus);
        (bool ok, ) = BURN.call{value: surplus}("");
        require(ok, "burn failed");
    }

    function burnTokenSurplus(address token) external nonReentrant {
        uint256 balance = IERC20(token).balanceOf(address(this));
        uint256 liabilities = totalTokenLiabilities[token];
        if (balance <= liabilities) revert InvalidAmount();
        uint256 surplus = balance - liabilities;
        emit SurplusBurned(token, surplus);
        IERC20(token).safeTransfer(BURN, surplus);
    }

    // ---------------- entitlement helpers ----------------
    function _entitlement(uint256 snapshot, uint256 vaultId, uint256 idx) private view returns (uint256) {
        Beneficiary[] storage list = _beneficiaries[vaultId];
        uint256 share = (snapshot * list[idx].shareBps) / BPS_DENOMINATOR;
        if (idx == 0) {
            uint256 allocated;
            for (uint256 i = 0; i < list.length; i++) {
                allocated += (snapshot * list[i].shareBps) / BPS_DENOMINATOR;
            }
            share += snapshot - allocated; // rounding remainder to first beneficiary, nothing stuck
        }
        return share;
    }

    function _callerBeneficiaryIndex(uint256 vaultId, Vault storage v) private view returns (uint256) {
        Beneficiary[] storage list = _beneficiaries[vaultId];
        for (uint256 i = 0; i < list.length; i++) {
            if (msg.sender == list[i].account) return i;
        }
        // Contingent backup: only if primary's share still sits unclaimed
        // BACKUP_RECOVERY_DELAY after finalization (lost key / deceased heir).
        if (block.timestamp > uint256(v.finalizedAt) + BACKUP_RECOVERY_DELAY) {
            for (uint256 i = 0; i < list.length; i++) {
                if (list[i].backup != address(0) && msg.sender == list[i].backup) return i;
            }
        }
        revert NotAuthorized();
    }

    function _snapshotNativeIfNeeded(uint256 vaultId, Vault storage v) private {
        if (!_snapshotNativeTaken[vaultId]) {
            _snapshotNativeTaken[vaultId] = true;
            _snapshotNative[vaultId] = v.nativeBalance;
        }
    }

    function _snapshotTokenIfNeeded(uint256 vaultId, address token) private {
        if (!_snapshotTokenTaken[vaultId][token]) {
            _snapshotTokenTaken[vaultId][token] = true;
            _snapshotToken[vaultId][token] = tokenBalances[vaultId][token];
        }
    }

    function _snapshot1155IfNeeded(uint256 vaultId, address collection, uint256 tokenId) private {
        if (!_snapshot1155Taken[vaultId][collection][tokenId]) {
            _snapshot1155Taken[vaultId][collection][tokenId] = true;
            _snapshot1155[vaultId][collection][tokenId] = erc1155Balances[vaultId][collection][tokenId];
        }
    }

    // ---------------- enumerable-list maintenance (no stale entries) ----------------
    function _removeToken(uint256 vaultId, address token) private {
        uint256 idxPlus = _tokenIndex[vaultId][token];
        if (idxPlus == 0) return;
        address[] storage list = _tokens[vaultId];
        uint256 idx = idxPlus - 1;
        address last = list[list.length - 1];
        list[idx] = last;
        _tokenIndex[vaultId][last] = idx + 1;
        list.pop();
        delete _tokenIndex[vaultId][token];
    }

    function _removeNFT(uint256 vaultId, address collection, uint256 tokenId) private {
        uint256 idxPlus = _nftIndex[vaultId][collection][tokenId];
        if (idxPlus == 0) return;
        NFTRef[] storage list = _nfts[vaultId];
        uint256 idx = idxPlus - 1;
        NFTRef memory last = list[list.length - 1];
        list[idx] = last;
        _nftIndex[vaultId][last.collection][last.tokenId] = idx + 1;
        list.pop();
        delete _nftIndex[vaultId][collection][tokenId];
    }

    function _remove1155(uint256 vaultId, address collection, uint256 tokenId) private {
        uint256 idxPlus = _erc1155Index[vaultId][collection][tokenId];
        if (idxPlus == 0) return;
        ERC1155Ref[] storage list = _erc1155s[vaultId];
        uint256 idx = idxPlus - 1;
        ERC1155Ref memory last = list[list.length - 1];
        list[idx] = last;
        _erc1155Index[vaultId][last.collection][last.tokenId] = idx + 1;
        list.pop();
        delete _erc1155Index[vaultId][collection][tokenId];
    }

    // ---------------- receiver hooks (strict handshake) ----------------
    function onERC721Received(address operator, address from, uint256 id, bytes calldata)
        external override returns (bytes4)
    {
        require(
            msg.sender == _expectedCollection && from == _expectedFrom && id == _expectedId
                && operator == address(this),
            "Use depositNFT"
        );
        _expectedCollection = address(0);
        _expectedFrom = address(0);
        _expectedId = 0;
        return this.onERC721Received.selector;
    }

    function onERC1155Received(address operator, address from, uint256 id, uint256, bytes calldata)
        external override returns (bytes4)
    {
        // Inbound deposit handshake, or our own outbound withdrawal transfer.
        bool inbound = msg.sender == _expectedCollection && from == _expectedFrom && id == _expectedId
            && operator == address(this);
        bool outbound = from == address(this);
        require(inbound || outbound, "Use depositERC1155");
        if (inbound) {
            _expectedCollection = address(0);
            _expectedFrom = address(0);
            _expectedId = 0;
        }
        return this.onERC1155Received.selector;
    }

    function onERC1155BatchReceived(
        address operator, address from, uint256[] calldata ids, uint256[] calldata amounts, bytes calldata
    ) external override returns (bytes4) {
        require(
            msg.sender == _expectedCollection && from == _expectedFrom && operator == address(this)
                && keccak256(abi.encode(ids, amounts)) == _expectedBatchHash,
            "Use depositERC1155Batch"
        );
        _expectedCollection = address(0);
        _expectedFrom = address(0);
        _expectedBatchHash = bytes32(0);
        return this.onERC1155BatchReceived.selector;
    }
    function supportsInterface(bytes4 interfaceId) external pure override returns (bool) {
        return interfaceId == type(IERC165).interfaceId
            || interfaceId == type(IERC721Receiver).interfaceId
            || interfaceId == type(IERC1155Receiver).interfaceId;
    }

    // ---------------- views ----------------
    function _vault(uint256 vaultId) private view returns (Vault storage v) {
        v = vaults[vaultId];
        if (v.owner == address(0)) revert UnknownVault();
    }

    function _onlyOwnerActive(uint256 vaultId) private view returns (Vault storage v) {
        v = _vault(vaultId);
        if (msg.sender != v.owner) revert NotOwner();
        if (v.state == State.Claimed || v.state == State.Closed) revert VaultNotActive();
    }

    function _beneficiary(uint256 vaultId, uint256 index) private view returns (Beneficiary storage) {
        if (index >= _beneficiaries[vaultId].length) revert InvalidBeneficiaries();
        return _beneficiaries[vaultId][index];
    }

    function getBeneficiaries(uint256 vaultId) external view returns (Beneficiary[] memory) {
        return _beneficiaries[vaultId];
    }

    function getPendingBeneficiaries(uint256 vaultId) external view returns (Beneficiary[] memory) {
        return _pendingBeneficiaries[vaultId];
    }

    function getOwnerVaults(address owner) external view returns (uint256[] memory) {
        return _ownerVaults[owner];
    }

    function timeUntilExpiry(uint256 vaultId) external view returns (uint256) {
        Vault storage v = vaults[vaultId];
        if (v.state != State.Active) return 0;
        uint256 expiry = uint256(v.lastCheckIn) + v.timeout;
        return block.timestamp >= expiry ? 0 : expiry - block.timestamp;
    }
    function nativeEntitlementRemaining(uint256 vaultId, uint256 idx) external view returns (uint256) {
        Vault storage v = vaults[vaultId];
        if (v.state != State.Claimed) return 0;
        uint256 snapshot = _snapshotNativeTaken[vaultId] ? _snapshotNative[vaultId] : v.nativeBalance;
        uint256 entitled = _entitlement(snapshot, vaultId, idx);
        uint256 withdrawn = _nativeWithdrawn[vaultId][idx];
        return entitled > withdrawn ? entitled - withdrawn : 0;
    }

    function getTokens(uint256 vaultId, uint256 offset, uint256 limit) external view returns (address[] memory page) {
        address[] storage list = _tokens[vaultId];
        if (offset >= list.length) return new address[](0);
        uint256 end = offset + limit > list.length ? list.length : offset + limit;
        page = new address[](end - offset);
        for (uint256 i = offset; i < end; i++) page[i - offset] = list[i];
    }

    function getNFTs(uint256 vaultId, uint256 offset, uint256 limit) external view returns (NFTRef[] memory page) {
        NFTRef[] storage list = _nfts[vaultId];
        if (offset >= list.length) return new NFTRef[](0);
        uint256 end = offset + limit > list.length ? list.length : offset + limit;
        page = new NFTRef[](end - offset);
        for (uint256 i = offset; i < end; i++) page[i - offset] = list[i];
    }

    function getERC1155s(uint256 vaultId, uint256 offset, uint256 limit) external view returns (ERC1155Ref[] memory page) {
        ERC1155Ref[] storage list = _erc1155s[vaultId];
        if (offset >= list.length) return new ERC1155Ref[](0);
        uint256 end = offset + limit > list.length ? list.length : offset + limit;
        page = new ERC1155Ref[](end - offset);
        for (uint256 i = offset; i < end; i++) page[i - offset] = list[i];
    }

    function tokenCount(uint256 vaultId) external view returns (uint256) { return _tokens[vaultId].length; }
    function nftCount(uint256 vaultId) external view returns (uint256) { return _nfts[vaultId].length; }
    function erc1155Count(uint256 vaultId) external view returns (uint256) { return _erc1155s[vaultId].length; }

    /// @dev Direct native sends are untracked surplus (see burnNativeSurplus).
    /// Use depositNative so funds are credited to your vault.
    receive() external payable {}
}
