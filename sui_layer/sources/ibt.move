module sui_layer::ibt {
    use std::string::{Self, String};
    use sui::coin::{Self, TreasuryCap, Coin};
    use sui::event;
    use sui::url;

    // The One-Time-Witness (OTW) for the coin
    public struct IBT has drop {}

    // Event: Emitted when a user burns tokens to bridge to Ethereum
    public struct BridgeBurnEvent has copy, drop {
        amount: u64,
        sender: address,
        eth_recipient: String 
    }

    // 1. Initialize the Coin
    fun init(witness: IBT, ctx: &mut TxContext) {
        let (treasury, metadata) = coin::create_currency(
            witness, 
            9, // Decimals
            b"IBT", 
            b"InterBlockchainToken", 
            b"Bridge Token", 
            option::some(url::new_unsafe_from_bytes(b"https://example.com/icon.png")), 
            ctx
        );
        
        // Freeze metadata (so it can't be changed)
        transfer::public_freeze_object(metadata);
        
        // Send the "Minting Capability" to the deployer (You)
        transfer::public_transfer(treasury, tx_context::sender(ctx));
    }

    // 2. BRIDGE MINT: Only the holder of TreasuryCap (Backend) can call this
    public entry fun mint(
        treasury_cap: &mut TreasuryCap<IBT>, 
        amount: u64, 
        recipient: address, 
        ctx: &mut TxContext
    ) {
        let coin = coin::mint(treasury_cap, amount, ctx);
        transfer::public_transfer(coin, recipient);
    }

    // 3. USER BURN: User destroys coin + specifies Eth address
    public entry fun burn(
        coin: Coin<IBT>, 
        eth_recipient: String, 
        _ctx: &mut TxContext // Context not strictly needed but good practice
    ) {
        let amount = coin::value(&coin);
        let sender = tx_context::sender(_ctx);

        // "Burn" by sending to the 0x0 address (nobody owns this)
        transfer::public_transfer(coin, @0x0);

        // Emit event for the backend listener
        event::emit(BridgeBurnEvent {
            amount,
            sender,
            eth_recipient
        });
    }
}
