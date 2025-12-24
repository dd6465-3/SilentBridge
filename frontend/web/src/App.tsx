import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface IdentityData {
  id: string;
  name: string;
  encryptedValue: number;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [identities, setIdentities] = useState<IdentityData[]>([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingIdentity, setCreatingIdentity] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newIdentityData, setNewIdentityData] = useState({ name: "", value: "", description: "" });
  const [selectedIdentity, setSelectedIdentity] = useState<IdentityData | null>(null);
  const [decryptedValue, setDecryptedValue] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [stats, setStats] = useState({ total: 0, verified: 0, encrypted: 0, pending: 0 });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) {
        return;
      }
      
      if (isInitialized) {
        return;
      }
      
      if (fhevmInitializing) {
        return;
      }
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed." 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setIdentities([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const identitiesList: IdentityData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          identitiesList.push({
            id: businessId,
            name: businessData.name,
            encryptedValue: 0,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading identity data:', e);
        }
      }
      
      setIdentities(identitiesList);
      updateStats(identitiesList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data from blockchain" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setIdentities([]);
    }
  };

  const updateStats = (data: IdentityData[]) => {
    setStats({
      total: data.length,
      verified: data.filter(item => item.isVerified).length,
      encrypted: data.length,
      pending: data.filter(item => !item.isVerified).length
    });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect your wallet" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please wait for FHEVM initialization" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createIdentity = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingIdentity(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating identity with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      const intValue = parseInt(newIdentityData.value) || 0;
      const businessId = `identity-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, intValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newIdentityData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        0,
        0,
        newIdentityData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Identity created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewIdentityData({ name: "", value: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingIdentity(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect your wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data is already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleCheckAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("No contract");
      
      const isAvailable = await contract.isAvailable();
      
      if (isAvailable) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Contract is available" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
      }
    } catch (e) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Check failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const steps = [
    { title: "Import Data", description: "Encrypt offline identity data" },
    { title: "FHE Processing", description: "Homomorphic computations" },
    { title: "Verify", description: "On-chain verification" },
    { title: "Sync", description: "Cross-chain synchronization" }
  ];

  if (loading) return (
    <div className="loading-screen">
      <div className="loading-spinner"></div>
      <p>Initializing Silent Bridge...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">🌉</div>
          <h1>SilentBridge</h1>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={handleCheckAvailability}
            className="check-btn"
          >
            Check Availability
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet to create" : !isInitialized ? "FHEVM initializing..." : ""}
          >
            + New Identity
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      {!isConnected && (
        <div className="connection-banner">
          <div className="banner-content">
            <span className="banner-icon">🔐</span>
            <div className="banner-text">
              <strong>Connect Your Wallet</strong> to initialize FHE SDK
            </div>
            <button 
              className="banner-close" 
              onClick={() => setShowConnectPrompt(false)}
            >
              ×
            </button>
          </div>
        </div>
      )}
      
      {showConnectPrompt && (
        <div className="modal-overlay">
          <div className="connect-prompt-modal">
            <div className="modal-header">
              <h2>Connect Wallet Required</h2>
              <button onClick={() => setShowConnectPrompt(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="connect-icon">🔐</div>
              <h3>Wallet Connection Required</h3>
              <p>To perform this action, you need to connect your wallet.</p>
              
              <div className="connect-steps">
                <div className="step">
                  <div className="step-number">1</div>
                  <div className="step-content">
                    <h4>Connect Wallet</h4>
                    <p>Use the button in the top right corner</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">2</div>
                  <div className="step-content">
                    <h4>Initialize FHE</h4>
                    <p>FHEVM will initialize automatically</p>
                  </div>
                </div>
              </div>
              
              <div className="wallet-connect-center">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowConnectPrompt(false)} className="cancel-btn">Cancel</button>
            </div>
          </div>
        </div>
      )}
      
      <div className="main-content">
        <div className="stats-section">
          <div className="stat-card gold">
            <h3>Total Identities</h3>
            <div className="stat-value">{stats.total}</div>
            <div className="stat-trend">FHE Encrypted</div>
          </div>
          
          <div className="stat-card silver">
            <h3>Verified</h3>
            <div className="stat-value">{stats.verified}</div>
            <div className="stat-trend">On-chain Verified</div>
          </div>
          
          <div className="stat-card titanium">
            <h3>Pending</h3>
            <div className="stat-value">{stats.pending}</div>
            <div className="stat-trend">Awaiting Verification</div>
          </div>
        </div>
        
        <div className="process-steps">
          {steps.map((step, index) => (
            <div 
              key={index} 
              className={`step-item ${index === activeStep ? 'active' : ''} ${index < activeStep ? 'completed' : ''}`}
              onClick={() => setActiveStep(index)}
            >
              <div className="step-number">{index + 1}</div>
              <div className="step-content">
                <h4>{step.title}</h4>
                <p>{step.description}</p>
              </div>
            </div>
          ))}
        </div>
        
        <div className="fhe-explanation">
          <h2>FHE Process</h2>
          <div className="fhe-flow">
            <div className="flow-step">
              <div className="step-icon">🔐</div>
              <div className="step-content">
                <h4>Offline Encryption</h4>
                <p>Data encrypted with FHE before reaching blockchain</p>
              </div>
            </div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">
              <div className="step-icon">⚡</div>
              <div className="step-content">
                <h4>Homomorphic Verification</h4>
                <p>Computations on encrypted data</p>
              </div>
            </div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">
              <div className="step-icon">✓</div>
              <div className="step-content">
                <h4>Proof Submission</h4>
                <p>Decryption proof verified on-chain</p>
              </div>
            </div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">
              <div className="step-icon">🌐</div>
              <div className="step-content">
                <h4>Cross-chain Sync</h4>
                <p>Privacy credentials synchronized</p>
              </div>
            </div>
          </div>
        </div>
        
        <div className="identities-section">
          <div className="section-header">
            <h2>Identity Registry</h2>
            <div className="header-actions">
              <button 
                onClick={loadData} 
                className="refresh-btn"
              >
                Refresh
              </button>
            </div>
          </div>
          
          {!isConnected && (
            <div className="view-only-notice">
              <div className="notice-icon">👀</div>
              <div className="notice-content">
                <h4>View Only Mode</h4>
                <p>Connect wallet to enable FHE operations</p>
              </div>
            </div>
          )}
          
          <div className="identities-list">
            {identities.length === 0 ? (
              <div className="no-identities">
                <p>No identities found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                  title={!isConnected ? "Connect wallet to create" : !isInitialized ? "FHEVM initializing..." : ""}
                >
                  {!isConnected ? "Connect Wallet" : "Create First Identity"}
                </button>
              </div>
            ) : identities.map((identity, index) => (
              <div 
                className={`identity-item ${selectedIdentity?.id === identity.id ? "selected" : ""} ${identity.isVerified ? "verified" : ""}`} 
                key={index}
                onClick={() => {
                  setSelectedIdentity(identity);
                  if (identity.isVerified) {
                    setDecryptedValue(identity.decryptedValue);
                  } else {
                    setDecryptedValue(null);
                  }
                }}
              >
                <div className="identity-title">{identity.name}</div>
                <div className="identity-meta">
                  <span>Created: {new Date(identity.timestamp * 1000).toLocaleDateString()}</span>
                </div>
                <div className="identity-status">
                  {identity.isVerified ? "✅ Verified" : "🔒 Encrypted"}
                  {identity.isVerified && identity.decryptedValue > 0 && (
                    <span className="verified-value">Value: {identity.decryptedValue}</span>
                  )}
                </div>
                <div className="identity-description">{identity.description}</div>
                <div className="identity-creator">Creator: {identity.creator.substring(0, 6)}...{identity.creator.substring(38)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-identity-modal">
            <div className="modal-header">
              <h2>New Identity</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="fhe-notice">
                <strong>FHE 🔐 Encryption</strong>
                <p>Identity value encrypted with FHE (Integer only)</p>
              </div>
              
              <div className="form-group">
                <label>Identity Name *</label>
                <input 
                  type="text" 
                  value={newIdentityData.name} 
                  onChange={(e) => setNewIdentityData({...newIdentityData, name: e.target.value})} 
                  placeholder="Enter identity name..." 
                />
              </div>
              
              <div className="form-group">
                <label>Identity Value (Integer) *</label>
                <input 
                  type="number" 
                  value={newIdentityData.value} 
                  onChange={(e) => setNewIdentityData({...newIdentityData, value: e.target.value})} 
                  placeholder="Enter integer value..." 
                  step="1"
                  min="0"
                />
                <div className="data-type-label">FHE Encrypted Integer</div>
              </div>
              
              <div className="form-group">
                <label>Description</label>
                <input 
                  type="text" 
                  value={newIdentityData.description} 
                  onChange={(e) => setNewIdentityData({...newIdentityData, description: e.target.value})} 
                  placeholder="Enter description..." 
                />
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createIdentity} 
                disabled={creatingIdentity || isEncrypting || !newIdentityData.name || !newIdentityData.value} 
                className="submit-btn"
              >
                {creatingIdentity || isEncrypting ? "Encrypting..." : "Create Identity"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedIdentity && (
        <div className="modal-overlay">
          <div className="identity-detail-modal">
            <div className="modal-header">
              <h2>Identity Details</h2>
              <button onClick={() => {
                setSelectedIdentity(null);
                setDecryptedValue(null);
              }} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="identity-info">
                <div className="info-item">
                  <span>Name:</span>
                  <strong>{selectedIdentity.name}</strong>
                </div>
                <div className="info-item">
                  <span>Creator:</span>
                  <strong>{selectedIdentity.creator.substring(0, 6)}...{selectedIdentity.creator.substring(38)}</strong>
                </div>
                <div className="info-item">
                  <span>Created:</span>
                  <strong>{new Date(selectedIdentity.timestamp * 1000).toLocaleDateString()}</strong>
                </div>
                <div className="info-item">
                  <span>Description:</span>
                  <strong>{selectedIdentity.description}</strong>
                </div>
              </div>
              
              <div className="data-section">
                <h3>Encrypted Data</h3>
                
                <div className="data-row">
                  <div className="data-label">Encrypted Value:</div>
                  <div className="data-value">
                    {selectedIdentity.isVerified ? 
                      `${selectedIdentity.decryptedValue} (Verified)` : 
                      decryptedValue !== null ? 
                      `${decryptedValue} (Decrypted)` : 
                      "🔒 FHE Encrypted"
                    }
                  </div>
                  {!isConnected ? (
                    <button 
                      className="decrypt-btn disabled"
                      title="Connect wallet to decrypt"
                    >
                      🔐 Connect to Decrypt
                    </button>
                  ) : !isInitialized ? (
                    <button 
                      className="decrypt-btn disabled"
                      title="FHEVM initializing..."
                    >
                      ⏳ Initializing...
                    </button>
                  ) : (
                    <button 
                      className={`decrypt-btn ${(selectedIdentity.isVerified || decryptedValue !== null) ? 'decrypted' : ''}`}
                      onClick={async () => {
                        if (selectedIdentity.isVerified || decryptedValue !== null) {
                          setDecryptedValue(null);
                        } else {
                          const result = await handleDecryptClick(selectedIdentity.id);
                          if (result !== null) {
                            setDecryptedValue(result);
                          }
                        }
                      }} 
                      disabled={isDecrypting}
                    >
                      {isDecrypting ? (
                        "🔓 Decrypting..."
                      ) : selectedIdentity.isVerified ? (
                        "✅ Verified"
                      ) : decryptedValue !== null ? (
                        "🔄 Re-verify"
                      ) : (
                        "🔓 Decrypt"
                      )}
                    </button>
                  )}
                </div>
                
                <div className="fhe-info">
                  <div className="fhe-icon">🔐</div>
                  <div>
                    <strong>FHE Process</strong>
                    <p>Data encrypted on-chain. Click Decrypt to perform offline decryption and on-chain verification.</p>
                    {!isConnected && (
                      <p className="fhe-warning">⚠️ Wallet connection required</p>
                    )}
                  </div>
                </div>
              </div>
              
              {(selectedIdentity.isVerified || decryptedValue !== null) && (
                <div className="analysis-section">
                  <h3>Data Analysis</h3>
                  <div className="decrypted-values">
                    <div className="value-item">
                      <span>Decrypted Value:</span>
                      <strong>
                        {selectedIdentity.isVerified ? 
                          `${selectedIdentity.decryptedValue} (Verified)` : 
                          `${decryptedValue} (Local)`
                        }
                      </strong>
                      <span className={`data-badge ${selectedIdentity.isVerified ? 'verified' : 'local'}`}>
                        {selectedIdentity.isVerified ? 'Verified' : 'Local'}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
            
            <div className="modal-footer">
              <button onClick={() => {
                setSelectedIdentity(null);
                setDecryptedValue(null);
              }} className="close-btn">Close</button>
              {!selectedIdentity.isVerified && isConnected && isInitialized && (
                <button 
                  onClick={async () => {
                    const result = await handleDecryptClick(selectedIdentity.id);
                    if (result !== null) {
                      setDecryptedValue(result);
                    }
                  }} 
                  disabled={isDecrypting}
                  className="verify-btn"
                >
                  {isDecrypting ? "Verifying..." : "Verify on-chain"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="loading-spinner small"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;