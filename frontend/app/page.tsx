"use client";

import { useState, useEffect } from "react";
import { useAccount, useConnect, useDisconnect, useWriteContract, useReadContract, useWaitForTransactionReceipt } from "wagmi";
import { injected } from "wagmi/connectors";
import { ConnectButton, useCurrentAccount, useSignAndExecuteTransaction, useSuiClient } from "@mysten/dapp-kit";
import { Transaction } from "@mysten/sui/transactions";
import { parseEther, formatEther } from "viem";

// --- CONFIGURATION (PASTE YOUR IDS HERE) ---
const ETH_CONTRACT_ADDRESS = "0x5FbDB2315678afecb367f032d93F642f64180aa3"; // Replace if different
const SUI_PACKAGE_ID = "0x45d76a394dd1d5cd6c8d5a54603ce04f5b07a337117457883e8bf5ac3871dcea"; // From your saved notes
const SUI_MODULE_NAME = "ibt"; 

// Derived Constant
const SUI_COIN_TYPE = `${SUI_PACKAGE_ID}::${SUI_MODULE_NAME}::IBT`;

// --- ETHEREUM ABI ---
const ETH_ABI = [
  {
    "type": "function",
    "name": "burn",
    "inputs": [{ "name": "amount", "type": "uint256" }, { "name": "suiRecipient", "type": "string" }],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "balanceOf",
    "inputs": [{ "name": "account", "type": "address" }],
    "outputs": [{ "name": "", "type": "uint256" }],
    "stateMutability": "view"
  }
] as const;

export default function Home() {
  const [amount, setAmount] = useState("");
  const [direction, setDirection] = useState<"ETH_TO_SUI" | "SUI_TO_ETH">("ETH_TO_SUI");
  const [status, setStatus] = useState("");

  // --- ETHEREUM HOOKS ---
  const { address: ethAddress, isConnected: isEthConnected } = useAccount();
  const { connect } = useConnect();
  const { disconnect } = useDisconnect();
  const { writeContractAsync } = useWriteContract();

  // Fetch Eth Balance
  const { data: ethBalance, refetch: refetchEth } = useReadContract({
    address: ETH_CONTRACT_ADDRESS,
    abi: ETH_ABI,
    functionName: "balanceOf",
    args: ethAddress ? [ethAddress] : undefined,
  });

  // --- SUI HOOKS ---
  const suiClient = useSuiClient();
  const suiAccount = useCurrentAccount();
  const { mutate: signAndExecuteTransaction } = useSignAndExecuteTransaction();
  const [suiBalance, setSuiBalance] = useState<string>("0");

  // Fetch Sui Balance manually
  const fetchSuiBalance = async () => {
    if (!suiAccount) return;
    const { totalBalance } = await suiClient.getBalance({
      owner: suiAccount.address,
      coinType: SUI_COIN_TYPE
    });
    setSuiBalance(totalBalance);
  };

  useEffect(() => {
    fetchSuiBalance();
    const interval = setInterval(fetchSuiBalance, 5000); // Poll every 5s
    return () => clearInterval(interval);
  }, [suiAccount]);

  // --- HANDLER: ETH -> SUI ---
  const bridgeToSui = async () => {
    if (!amount || !suiAccount) return alert("Please connect Sui wallet and enter amount");
    setStatus("Burning on Ethereum...");
    
    try {
      // 1. Burn on Eth
      const hash = await writeContractAsync({
        address: ETH_CONTRACT_ADDRESS,
        abi: ETH_ABI,
        functionName: "burn",
        args: [BigInt(amount) * BigInt(1e9), suiAccount.address], // Assuming 9 decimals for simplicity to match Sui
      });
      setStatus(`Burn TX Sent: ${hash}. Waiting for Bridge...`);
      // In a real app, we would wait for the backend to confirm, but here we just wait for the TX
    } catch (e: any) {
      console.error(e);
      setStatus("Error: " + e.message);
    }
  };

  // --- HANDLER: SUI -> ETH ---
  const bridgeToEth = async () => {
    if (!amount || !ethAddress) return alert("Please connect Eth wallet and enter amount");
    setStatus("Preparing Sui Transaction...");

    try {
      const tx = new Transaction();
      const amountInMist = BigInt(amount) * BigInt(1e9); // 9 decimals

      // 1. Get user's coins
      const { data: coins } = await suiClient.getCoins({
        owner: suiAccount!.address,
        coinType: SUI_COIN_TYPE
      });

      if (coins.length === 0) throw new Error("No IBT coins found");

      // 2. Merge coins if necessary (Simplified: assume primary coin has enough or just take first)
      // Ideally we merge, but for this demo we'll try to split from the first coin with enough balance
      const primaryCoin = coins.find(c => BigInt(c.balance) >= amountInMist);
      
      let coinToBurn;
      
      if (primaryCoin) {
        // Split from the primary coin
        const [splitCoin] = tx.splitCoins(tx.object(primaryCoin.coinObjectId), [tx.pure.u64(amountInMist)]);
        coinToBurn = splitCoin;
      } else {
        // If no single coin is big enough, this simple demo fails. 
        // (Production requires merging coins first)
        alert("Please consolidate your coins or send a smaller amount.");
        return;
      }

      // 3. Move Call to Burn
      tx.moveCall({
        target: `${SUI_PACKAGE_ID}::${SUI_MODULE_NAME}::burn`,
        arguments: [
          coinToBurn,
          tx.pure.string(ethAddress)
        ],
      });

      // 4. Execute
      signAndExecuteTransaction(
        { transaction: tx },
        {
          onSuccess: (result) => {
            setStatus(`Burned on Sui! Digest: ${result.digest}. Backend will mint on Eth shortly.`);
            setTimeout(() => refetchEth(), 5000); // Refresh Eth balance
          },
          onError: (err) => {
            setStatus("Sui Transaction Failed: " + err.message);
          }
        }
      );
    } catch (e: any) {
      console.error(e);
      setStatus("Error: " + e.message);
    }
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-between p-24 bg-gray-900 text-white">
      <div className="z-10 max-w-5xl w-full items-center justify-between font-mono text-sm lg:flex">
        <h1 className="text-4xl font-bold bg-gradient-to-r from-blue-500 to-purple-500 bg-clip-text text-transparent">
          IBT Bridge 🌉
        </h1>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-12 w-full max-w-4xl mt-10">
        
        {/* ETHEREUM CARD */}
        <div className="border border-blue-500 rounded-xl p-6 bg-gray-800">
          <h2 className="text-2xl font-bold mb-4 text-blue-400">Ethereum (Anvil)</h2>
          
          {!isEthConnected ? (
            <button 
              onClick={() => connect({ connector: injected() })}
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded w-full"
            >
              Connect MetaMask
            </button>
          ) : (
            <div>
              <p className="mb-2 truncate">Addr: {ethAddress}</p>
              <p className="text-xl font-bold mb-4">Balance: {ethBalance ? Number(ethBalance) / 1e9 : 0} IBT</p>
              <button onClick={() => disconnect()} className="text-xs text-red-400">Disconnect</button>
            </div>
          )}
        </div>

        {/* SUI CARD */}
        <div className="border border-purple-500 rounded-xl p-6 bg-gray-800">
          <h2 className="text-2xl font-bold mb-4 text-purple-400">Sui (Localnet)</h2>
          <div className="w-full">
            <ConnectButton />
          </div>
          {suiAccount && (
            <div className="mt-4">
               <p className="text-xl font-bold">Balance: {Number(suiBalance) / 1e9} IBT</p>
            </div>
          )}
        </div>
      </div>

      {/* BRIDGE CONTROLS */}
      <div className="mt-12 w-full max-w-lg bg-gray-800 p-8 rounded-xl border border-gray-700 shadow-2xl">
        <h3 className="text-xl font-bold mb-6 text-center">Transfer Tokens</h3>
        
        <div className="flex justify-center mb-6 space-x-4">
            <button 
                onClick={() => setDirection("ETH_TO_SUI")}
                className={`px-4 py-2 rounded ${direction === "ETH_TO_SUI" ? "bg-blue-600" : "bg-gray-700"}`}
            >
                Eth ➡️ Sui
            </button>
            <button 
                onClick={() => setDirection("SUI_TO_ETH")}
                className={`px-4 py-2 rounded ${direction === "SUI_TO_ETH" ? "bg-purple-600" : "bg-gray-700"}`}
            >
                Sui ➡️ Eth
            </button>
        </div>

        <div className="mb-6">
            <label className="block mb-2 text-sm text-gray-400">Amount (IBT)</label>
            <input 
                type="number" 
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full p-3 bg-gray-700 rounded border border-gray-600 text-white focus:outline-none focus:border-blue-500"
                placeholder="0.00"
            />
        </div>

        <button 
            onClick={direction === "ETH_TO_SUI" ? bridgeToSui : bridgeToEth}
            disabled={!isEthConnected || !suiAccount}
            className={`w-full font-bold py-4 rounded transition-all ${
                (!isEthConnected || !suiAccount) 
                ? "bg-gray-600 cursor-not-allowed" 
                : "bg-green-600 hover:bg-green-700"
            }`}
        >
            {(!isEthConnected || !suiAccount) ? "Connect Both Wallets" : "BRIDGE ASSETS 🚀"}
        </button>

        {status && (
            <div className="mt-6 p-4 bg-gray-900 rounded text-center text-yellow-400 border border-yellow-800 animate-pulse">
                {status}
            </div>
        )}
      </div>
    </main>
  );
}
