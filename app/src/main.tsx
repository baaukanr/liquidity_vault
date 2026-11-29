
import { Buffer } from 'buffer'
import React from 'react'
import ReactDOM from 'react-dom/client'

import {
  ConnectionProvider,
  WalletProvider,
} from '@solana/wallet-adapter-react'

import {
  WalletModalProvider,
} from '@solana/wallet-adapter-react-ui'

import '@solana/wallet-adapter-react-ui/styles.css'
import './index.css'

Object.assign(globalThis, { Buffer })

async function startApp() {
  const { default: App } = await import('./App')

  ReactDOM.createRoot(
    document.getElementById('root')!,
  ).render(
    <React.StrictMode>
      <ConnectionProvider
        endpoint="https://api.devnet.solana.com"
      >
        <WalletProvider
          wallets={[]}
          autoConnect={false}
        >
          <WalletModalProvider>
            <App />
          </WalletModalProvider>
        </WalletProvider>
      </ConnectionProvider>
    </React.StrictMode>,
  )
}

void startApp()
