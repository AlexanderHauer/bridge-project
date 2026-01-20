require('dotenv').config();
const { ethers } = require('ethers');
const { SuiClient, getFullnodeUrl } = require('@mysten/sui/client');
const { Ed25519Keypair } = require('@mysten/sui/keypairs/ed25519');
const { Transaction } = require('@mysten/sui/transactions');
const { fromB64 } = require('@mysten/sui/utils');

// --- SETUP ETHEREUM ---
const ethProvider = new ethers.JsonRpcProvider(process.env.ETH_RPC_URL);
const ethWallet = new ethers.Wallet(process.env.ETH_PRIVATE_KEY, ethProvider);
const ethAbi = [
    "event BridgeBurn(address indexed user, uint256 amount, string suiRecipient)",
    "function mint(address to, uint256 amount) external"
];
const ethContract = new ethers.Contract(process.env.ETH_CONTRACT_ADDRESS, ethAbi, ethWallet);

// --- SETUP SUI ---
const suiClient = new SuiClient({ url: process.env.SUI_RPC_URL });
// Load Sui Key
let keypair;
try {
    keypair = Ed25519Keypair.fromSecretKey(fromB64(process.env.SUI_PRIVATE_KEY).slice(1));
} catch (e) {
    // Fallback if key format is different
    keypair = Ed25519Keypair.fromSecretKey(fromB64(process.env.SUI_PRIVATE_KEY));
}

console.log("🌉 Bridge Backend Running...");
console.log(`- Ethereum Admin: ${ethWallet.address}`);
console.log(`- Sui Admin: ${keypair.toSuiAddress()}`);

// State to track the last event we processed on Sui to avoid duplicates
let lastTxDigest = null;

// --- ACTION: MINT ON SUI ---
async function mintOnSui(amount, recipient) {
    try {
        console.log(`Processing Mint on Sui: ${amount} IBT to ${recipient}`);
        const tx = new Transaction();
        tx.moveCall({
            target: `${process.env.SUI_PACKAGE_ID}::${process.env.SUI_MODULE_NAME}::mint`,
            arguments: [
                tx.object(process.env.SUI_TREASURY_CAP),
                tx.pure.u64(amount),
                tx.pure.address(recipient)
            ],
        });
        const result = await suiClient.signAndExecuteTransaction({
            signer: keypair,
            transaction: tx,
        });
        console.log(`✅ Minted on Sui! Digest: ${result.digest}`);
    } catch (e) {
        console.error("❌ Mint on Sui failed:", e);
    }
}

// --- ACTION: MINT ON ETHEREUM ---
async function mintOnEth(amount, recipient) {
    try {
        console.log(`Processing Mint on Eth: ${amount} IBT to ${recipient}`);
        // Send transaction
        const tx = await ethContract.mint(recipient, amount);
        console.log(`⏳ Transaction sent: ${tx.hash}`);
        await tx.wait();
        console.log(`✅ Minted on Eth!`);
    } catch (e) {
        console.error("❌ Mint on Eth failed:", e);
    }
}

// --- LISTENER: ETHEREUM -> SUI ---
console.log("Listening for ETH events...");
ethContract.on("BridgeBurn", async (user, amount, suiRecipient) => {
    console.log(`\n🔥 DETECTED BURN ON ETH: ${amount} from ${user}`);
    await mintOnSui(amount, suiRecipient);
});

// --- POLL: SUI -> ETHEREUM ---
// We poll every 2 seconds for new events
const EVENT_TYPE = `${process.env.SUI_PACKAGE_ID}::${process.env.SUI_MODULE_NAME}::BridgeBurnEvent`;

async function pollSuiEvents() {
    try {
        const events = await suiClient.queryEvents({
            query: { MoveEventType: EVENT_TYPE },
            limit: 1,
            order: 'descending'
        });

        if (events.data.length > 0) {
            const event = events.data[0];
            
            // Only process if it's a new transaction we haven't seen locally
            if (event.id.txDigest !== lastTxDigest) {
                lastTxDigest = event.id.txDigest;
                
                const { amount, sender, eth_recipient } = event.parsedJson;
                console.log(`\n🔥 DETECTED BURN ON SUI: ${amount} from ${sender}`);
                console.log(`- Destination: ${eth_recipient}`);
                
                await mintOnEth(amount, eth_recipient);
            }
        }
    } catch (e) {
        // Ignore polling errors (connection blips)
    }
    
    setTimeout(pollSuiEvents, 2000); // Check again in 2 seconds
}

console.log("Polling for SUI events...");
pollSuiEvents();
