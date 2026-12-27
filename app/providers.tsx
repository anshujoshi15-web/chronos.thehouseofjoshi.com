'use client';
import {useState} from 'react';
import {WagmiProvider,createConfig,http} from 'wagmi';
import {injected} from 'wagmi/connectors/injected';
import {sepolia,mainnet,polygon,base} from 'wagmi/chains';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
const config=createConfig({chains:[sepolia,mainnet,polygon,base],connectors:[injected()],transports:{[sepolia.id]:http(),[mainnet.id]:http(),[polygon.id]:http(),[base.id]:http()},ssr:true});
export default function Providers({children}:{children:React.ReactNode}){const [client]=useState(()=>new QueryClient());return <WagmiProvider config={config}><QueryClientProvider client={client}>{children}</QueryClientProvider></WagmiProvider>}
