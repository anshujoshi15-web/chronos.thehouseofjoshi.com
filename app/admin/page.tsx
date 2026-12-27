'use client'

import {useEffect, useState} from 'react'
import {useQuery} from '@tanstack/react-query'
import {createPublicClient, http, isAddress, zeroAddress, keccak256, formatEther, type Address, type Abi} from 'viem'
import {sepolia, mainnet, polygon, base} from 'viem/chains'
import runtime from '../../lib/runtime.json'
import abi from '../../lib/abi.json'

const houseWallet = '0x6736d2eA9807297F0e56967361B9410854B86a5f' satisfies Address
const networks = [sepolia, mainnet, polygon, base]
const clients = networks.map(chain => createPublicClient({chain,transport:http(undefined,{retryCount:1,timeout:8000})}))
const valid = (s:string):s is Address => isAddress(s) && s !== zeroAddress
const date = (n:bigint) => new Date(Number(n)*1000).toUTCString()

export default function Admin(){
  const [index,setIndex]=useState(0)
  const [address,setAddress]=useState('')
  const [owner,setOwner]=useState('')
  const [notice,setNotice]=useState('')
  const chain=networks[index]
  const client=clients[index]
  const explorer=chain.blockExplorers.default.url

  useEffect(()=>{
    try {
      const saved=JSON.parse(localStorage.getItem('chronos-config')||'null')
      const id=saved?.network ?? Number(process.env.NEXT_PUBLIC_CHAIN_ID||11155111)
      const i=networks.findIndex(n=>n.id===id)
      const contract=saved?.contract ?? process.env.NEXT_PUBLIC_VAULT_ADDRESS
      if(i>=0){
        setIndex(i)
        if(typeof contract==='string') setAddress(contract)
      }
    } catch {setNotice('Unable to load local settings.')}
  },[])

  const block=useQuery({
    queryKey:['admin-block',chain.id],queryFn:()=>client.getBlock(),
    refetchInterval:30000,retry:false
  })
  const check=useQuery({
    queryKey:['admin-code',chain.id,address],enabled:valid(address),retry:false,
    queryFn:async()=>{
      const code=await client.getCode({address:address as Address})
      return code && code!=='0x' ? keccak256(code)===runtime?'Matched':'Mismatch':'No code'
    }
  })
  const verified=check.isSuccess && check.data==='Matched' && !check.isFetching
  const vault=useQuery({
    queryKey:['admin-owner',chain.id,address,owner],
    enabled:verified&&valid(owner),retry:false,refetchInterval:30000,
    queryFn:async()=>{
      const latest=await client.getBlock()
      const opts={address:address as Address,abi:abi as Abi,args:[owner],blockNumber:latest.number}
      const [who,beneficiary,last,timeout,active]=await client.readContract({...opts,functionName:'vaults'}) as [Address,Address,bigint,bigint,boolean]
      if(who===zeroAddress) return null
      const balance=await client.readContract({...opts,functionName:'nativeBalances'}) as bigint
      return {beneficiary,last,expires:last+timeout,balance,number:latest.number,
        status:!active?'Finalized':latest.timestamp>last+timeout?'Eligible for claim':'Active'}
    }
  })
  const v=vault.data
  const result=!address?'Unconfigured':!valid(address)?'Invalid address':check.isFetching?'Checking…':check.isError?'RPC unavailable':check.data
  function save(){
    if(!verified) return
    try{
      localStorage.setItem('chronos-config',JSON.stringify({network:chain.id,contract:address}))
      setNotice('Saved for this browser. Reopen the dashboard to use these settings.')
    }catch{setNotice('Browser storage unavailable. Settings were not saved.')}
  }

  return <main className="max-w-7xl mx-auto px-5 md:px-10 py-7">
    <header className="flex flex-wrap items-center justify-between border-b pb-6 gap-4">
      <a href="/" className="flex gap-3 items-center"><img src="/hoj-chronos.png" alt="" width="54" height="54"/>
        <div><p className="eyebrow">The House of Joshi</p><p className="brand">CHRONOS <span className="gold">PROTOCOL</span></p></div>
      </a>
      <a className="secondary" href="/">← Vault dashboard</a>
    </header>
    <section className="flex flex-wrap items-center justify-between gap-5 py-10">
      <div><p className="eyebrow">Protocol oversight · Read only</p>
        <h1 style={{fontSize:'clamp(40px,5vw,68px)'}}>Admin <em>console</em></h1>
        <p className="muted">Inspect public vault data. This console cannot move funds or change beneficiaries.</p>
      </div>
      <button className="secondary" disabled={block.isFetching||check.isFetching||vault.isFetching}
        onClick={()=>{block.refetch();if(valid(address))check.refetch();if(verified&&valid(owner))vault.refetch()}}>↻ Refresh data</button>
    </section>
    <div className="summary grid md:grid-cols-3" aria-live="polite">
      <div className="panel"><p className="eyebrow">Network</p><p className="mt-4">{chain.name}</p><p className="muted mt-2">Chain ID {chain.id}</p></div>
      <div className="panel"><p className="eyebrow">Latest block</p><p className="mt-4">{block.isError?'RPC unavailable':block.data?.number.toLocaleString('en-US')||'Connecting…'}</p><p className="muted mt-2">{block.data&&!block.isError?date(block.data.timestamp):'Checks every 30 seconds'}</p></div>
      <div className="panel"><p className="eyebrow">Vault bytecode</p><p className="mt-4 gold">{result}</p><p className="muted mt-2">Compared with this build</p></div>
    </div>
    <div className="grid lg:grid-cols-2 gap-5 my-5">
      <section className="panel">
        <p className="eyebrow">01 / Deployment</p><h2 className="my-3">Verify contract</h2>
        <p className="muted">Use Sepolia test assets only. The contract has no independent audit.</p>
        <label htmlFor="network">Network</label>
        <select id="network" value={index} onChange={e=>{setIndex(Number(e.target.value));setAddress('');setNotice('')}}>
          {networks.map((n,i)=><option key={n.id} value={i}>{n.name}</option>)}
        </select>
        <label htmlFor="contract">JoshiChronosVault address</label>
        <input id="contract" placeholder="0x…" value={address} onChange={e=>{setAddress(e.target.value.trim());setNotice('')}}/>
        {valid(address)&&<a className="gold text-sm block mt-3" href={explorer+'/address/'+address} target="_blank" rel="noreferrer">View on {chain.blockExplorers.default.name} ↗</a>}
        <button className="action mt-5 w-full" disabled={!verified} onClick={save}>Save to this browser</button>
        <p role="status" className="muted mt-3">{notice||'Confirm the address independently before saving. A code match alone cannot identify the intended deployment.'}</p>
        <details className="muted mt-4"><summary className="cursor-pointer gold">Expected runtime hash</summary><code>{runtime}</code></details>
      </section>
      <section className="panel">
        <p className="eyebrow">02 / Monitoring</p><h2 className="my-3">Vault lookup</h2>
        <p className="muted">Check the beneficiary, native balance and heartbeat deadline by owner address.</p>
        <div className="my-5 border-y border-slate-700 py-4">
          <p className="eyebrow">House wallet</p>
          <code className="block text-sm my-3 break-all">{houseWallet}</code>
          <div className="flex flex-wrap gap-4 items-center">
            <button className="secondary" onClick={()=>setOwner(houseWallet)}>Use for lookup</button>
            <a className="gold text-sm" href={explorer+'/address/'+houseWallet} target="_blank" rel="noreferrer">View on {chain.blockExplorers.default.name} ↗</a>
          </div>
        </div>
        <label htmlFor="owner">Owner address</label>
        <input id="owner" placeholder="0x…" value={owner} onChange={e=>setOwner(e.target.value.trim())}/>
        <div aria-live="polite" className="mt-5 border-t border-slate-700 pt-5 muted">
          {!verified?'Verify a matching contract to enable lookup.':!owner?'Enter an owner address to see vault details.':!valid(owner)?'Enter a valid nonzero address.':vault.isError?'Unable to read this vault. Try refreshing.':vault.isPending?'Reading vault…':!v?'No vault found for this owner.':
          <dl className="grid gap-3">{Object.entries({
            Status:v.status,Beneficiary:v.beneficiary,'Native balance':formatEther(v.balance)+' '+chain.nativeCurrency.symbol,
            'Last check-in':date(v.last),'Inactivity deadline':date(v.expires),'Snapshot block':v.number.toString()
          }).map(([label,value])=><div key={label}><dt className="eyebrow">{label}</dt><dd className="text-white mt-1">{value}</dd></div>)}</dl>}
        </div>
      </section>
    </div>
  </main>
}
