pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract SilentBridge is ZamaEthereumConfig {
    
    struct IdentityData {
        string identifier;              
        euint32 encryptedCredential;    
        uint256 publicMetadata;         
        string description;             
        address creator;               
        uint256 timestamp;              
        uint32 decryptedCredential;    
        bool isVerified;               
    }
    
    mapping(string => IdentityData) public identityData;
    string[] public identityIds;
    
    event IdentityCreated(string indexed identityId, address indexed creator);
    event VerificationCompleted(string indexed identityId, uint32 decryptedCredential);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createIdentity(
        string calldata identityId,
        string calldata identifier,
        externalEuint32 encryptedCredential,
        bytes calldata inputProof,
        uint256 publicMetadata,
        string calldata description
    ) external {
        require(bytes(identityData[identityId].identifier).length == 0, "Identity already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedCredential, inputProof)), "Invalid encrypted input");
        
        identityData[identityId] = IdentityData({
            identifier: identifier,
            encryptedCredential: FHE.fromExternal(encryptedCredential, inputProof),
            publicMetadata: publicMetadata,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedCredential: 0,
            isVerified: false
        });
        
        FHE.allowThis(identityData[identityId].encryptedCredential);
        FHE.makePubliclyDecryptable(identityData[identityId].encryptedCredential);
        
        identityIds.push(identityId);
        emit IdentityCreated(identityId, msg.sender);
    }
    
    function completeVerification(
        string calldata identityId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(identityData[identityId].identifier).length > 0, "Identity does not exist");
        require(!identityData[identityId].isVerified, "Identity already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(identityData[identityId].encryptedCredential);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        identityData[identityId].decryptedCredential = decodedValue;
        identityData[identityId].isVerified = true;
        
        emit VerificationCompleted(identityId, decodedValue);
    }
    
    function getEncryptedCredential(string calldata identityId) external view returns (euint32) {
        require(bytes(identityData[identityId].identifier).length > 0, "Identity does not exist");
        return identityData[identityId].encryptedCredential;
    }
    
    function getIdentityData(string calldata identityId) external view returns (
        string memory identifier,
        uint256 publicMetadata,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedCredential
    ) {
        require(bytes(identityData[identityId].identifier).length > 0, "Identity does not exist");
        IdentityData storage data = identityData[identityId];
        
        return (
            data.identifier,
            data.publicMetadata,
            data.description,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedCredential
        );
    }
    
    function getAllIdentityIds() external view returns (string[] memory) {
        return identityIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}