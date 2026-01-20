// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "openzeppelin-contracts/contracts/token/ERC20/ERC20.sol";
import "openzeppelin-contracts/contracts/access/Ownable.sol";

contract IBT is ERC20, Ownable {
    // Event to alert the backend: "User X burned amount Y to go to Sui address Z"
    event BridgeBurn(address indexed user, uint256 amount, string suiRecipient);

    constructor() ERC20("InterBlockchainToken", "IBT") Ownable(msg.sender) {}

    // BRIDGE MINT: Only the owner (Backend) can mint to a user
    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }

    // USER BURN: User burns tokens to cross the bridge
    // We require the 'suiRecipient' string so we know where to send them on Sui
    function burn(uint256 amount, string memory suiRecipient) external {
        _burn(msg.sender, amount);
        emit BridgeBurn(msg.sender, amount, suiRecipient);
    }
}
