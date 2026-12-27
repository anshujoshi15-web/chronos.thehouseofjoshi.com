// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice One permanent vault per owner. Inheritance is finalized in constant gas;
/// assets are withdrawn individually so a broken token cannot block other assets.
contract JoshiChronosVault is ReentrancyGuard, IERC721Receiver {
    using SafeERC20 for IERC20;
    struct Vault { address owner; address beneficiary; uint256 lastCheckIn; uint256 timeoutDuration; bool isActive; }
    mapping(address => Vault) public vaults;
    mapping(address => uint256) public nativeBalances;
    mapping(address => mapping(address => uint256)) public tokenBalances;
    mapping(address => mapping(address => mapping(uint256 => bool))) public nftTracked;
    mapping(address => address[]) private tokens;
    mapping(address => mapping(address => bool)) private tokenSeen;
    struct NFT { address collection; uint256 tokenId; }
    mapping(address => NFT[]) private nfts;
    mapping(address => mapping(address => mapping(uint256 => bool))) private nftSeen;
    address private expectedCollection;
    address private expectedFrom;
    uint256 private expectedId;
    event VaultInitialized(address indexed owner, address indexed beneficiary, uint256 timeout);
    event CheckedIn(address indexed owner, uint256 timestamp);
    event BeneficiaryUpdated(address indexed owner, address indexed beneficiary);
    event InheritanceClaimed(address indexed owner, address indexed beneficiary);
    event Deposited(address indexed owner, address indexed asset, uint256 amountOrId);
    event Withdrawn(address indexed owner, address indexed asset, uint256 amountOrId, address recipient);
    modifier active() { require(vaults[msg.sender].isActive,"Vault inactive"); _; }
    function createVault(address beneficiary, uint256 timeoutDuration) external payable nonReentrant {
        require(beneficiary != address(0) && beneficiary != msg.sender,"Invalid beneficiary");
        require(timeoutDuration >= 1 days && timeoutDuration <= 36500 days,"Invalid timeout");
        require(vaults[msg.sender].owner == address(0),"Vault already exists");
        vaults[msg.sender] = Vault(msg.sender,beneficiary,block.timestamp,timeoutDuration,true);
        nativeBalances[msg.sender] = msg.value;
        emit VaultInitialized(msg.sender,beneficiary,timeoutDuration);
        if(msg.value>0) emit Deposited(msg.sender,address(0),msg.value);
    }
    function checkIn() external active { vaults[msg.sender].lastCheckIn=block.timestamp; emit CheckedIn(msg.sender,block.timestamp); }
    function updateBeneficiary(address beneficiary) external active {
        require(beneficiary!=address(0) && beneficiary!=msg.sender,"Invalid beneficiary");
        vaults[msg.sender].beneficiary=beneficiary; emit BeneficiaryUpdated(msg.sender,beneficiary);
    }
    function depositNative() external payable active nonReentrant {
        require(msg.value>0,"Zero amount"); nativeBalances[msg.sender]+=msg.value; emit Deposited(msg.sender,address(0),msg.value);
    }
    function depositToken(address token,uint256 amount) external active nonReentrant {
        require(token.code.length>0 && amount>0,"Invalid deposit");
        uint256 beforeBalance=IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransferFrom(msg.sender,address(this),amount);
        uint256 received=IERC20(token).balanceOf(address(this))-beforeBalance;
        require(received>0,"Nothing received"); tokenBalances[msg.sender][token]+=received;
        if(!tokenSeen[msg.sender][token]) {tokenSeen[msg.sender][token]=true; tokens[msg.sender].push(token);}
        emit Deposited(msg.sender,token,received);
    }
    function depositNFT(address collection,uint256 tokenId) external active nonReentrant {
        require(collection.code.length>0 && !nftTracked[msg.sender][collection][tokenId],"Invalid NFT");
        expectedCollection=collection; expectedFrom=msg.sender; expectedId=tokenId;
        IERC721(collection).safeTransferFrom(msg.sender,address(this),tokenId);
        require(expectedCollection==address(0) && IERC721(collection).ownerOf(tokenId)==address(this),"NFT not received");
        nftTracked[msg.sender][collection][tokenId]=true;
        if(!nftSeen[msg.sender][collection][tokenId]) {nftSeen[msg.sender][collection][tokenId]=true; nfts[msg.sender].push(NFT(collection,tokenId));}
        emit Deposited(msg.sender,collection,tokenId);
    }
    function onERC721Received(address operator,address from,uint256 id,bytes calldata) external returns(bytes4) {
        require(msg.sender==expectedCollection && from==expectedFrom && id==expectedId && operator==address(this),"Use depositNFT");
        expectedCollection=address(0); expectedFrom=address(0); expectedId=0; return this.onERC721Received.selector;
    }
    function isExpired(address owner) public view returns(bool) {
        Vault storage v=vaults[owner]; return v.isActive && block.timestamp>v.lastCheckIn+v.timeoutDuration;
    }
    function claimVault(address owner) external nonReentrant {
        require(msg.sender==vaults[owner].beneficiary,"Not the beneficiary"); _finalize(owner);
    }
    function _finalize(address owner) private {
        require(isExpired(owner),"Timeout not elapsed"); vaults[owner].isActive=false;
        emit InheritanceClaimed(owner,vaults[owner].beneficiary);
    }
    // A separate permissionless automation entry point cannot redirect assets.
    function checkUpkeep(bytes calldata data) external view returns(bool upkeepNeeded,bytes memory performData) {
        address owner=abi.decode(data,(address)); return(isExpired(owner),abi.encode(owner));
    }
    function performUpkeep(bytes calldata data) external nonReentrant { _finalize(abi.decode(data,(address))); }
    function _authorized(address owner) private view {
        Vault storage v=vaults[owner]; require(v.owner!=address(0),"Unknown vault");
        require(msg.sender==(v.isActive?v.owner:v.beneficiary),"Unauthorized");
    }
    function withdrawNative(address owner,uint256 amount,address payable recipient) external nonReentrant {
        _authorized(owner); require(recipient!=address(0) && amount>0 && amount<=nativeBalances[owner],"Invalid withdrawal");
        nativeBalances[owner]-=amount; (bool ok,)=recipient.call{value:amount}(""); require(ok,"Native transfer failed");
        emit Withdrawn(owner,address(0),amount,recipient);
    }
    function withdrawToken(address owner,address token,uint256 amount,address recipient) external nonReentrant {
        _authorized(owner); require(recipient!=address(0) && amount>0 && amount<=tokenBalances[owner][token],"Invalid withdrawal");
        tokenBalances[owner][token]-=amount; IERC20(token).safeTransfer(recipient,amount); emit Withdrawn(owner,token,amount,recipient);
    }
    function withdrawNFT(address owner,address collection,uint256 id,address recipient) external nonReentrant {
        _authorized(owner); require(recipient!=address(0) && nftTracked[owner][collection][id],"Invalid withdrawal");
        nftTracked[owner][collection][id]=false; IERC721(collection).safeTransferFrom(address(this),recipient,id);
        emit Withdrawn(owner,collection,id,recipient);
    }
    function getTokens(address owner) external view returns(address[] memory) {return tokens[owner];}
    function getNFTs(address owner) external view returns(NFT[] memory) {return nfts[owner];}
}
