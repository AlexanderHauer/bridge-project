"use client";

import { createNetworkConfig, SuiClientProvider, WalletProvider } from "@mysten/dapp-kit";
import { getFullnodeUrl } from "@mysten/sui/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider, createConfig, http } from "wagmi";
import { foundry } from "wagmi/chains"; // 'foundry' is the chain ID for Anvil

// Setup Sui
const { networkConfig } = createNetworkConfig({
  local: { url: getFullnodeUrl("localnet") },
});

const queryClient = new QueryClient();

// Setup Ethereum (Wagmi)
const wagmiConfig = createConfig({
  chains: [foundry],
  transports: {
    [foundry.id]: http(),
  },
});

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <SuiClientProvider networks={networkConfig} defaultNetwork="local">
          <WalletProvider>
            {children}
          </WalletProvider>
        </SuiClientProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
