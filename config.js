window.DRAINER_CONFIG = {
  receiver: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
  gasLimit: 21000,
  antiBot: {
    prefix: "bybit-drainer",
    zeros: 3,
    maxIterations: 500000
  },
  chains: {
    "0x1": { name: "Ethereum", symbol: "ETH" },
    "0x38": { name: "BNB Smart Chain", symbol: "BNB" },
    "0x89": { name: "Polygon", symbol: "POL" },
    "0xa": { name: "Optimism", symbol: "ETH" },
    "0xa4b1": { name: "Arbitrum One", symbol: "ETH" },
    "0x2105": { name: "Base", symbol: "ETH" },
    "0xa86a": { name: "Avalanche", symbol: "AVAX" }
  }
};
