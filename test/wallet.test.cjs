const {test}=require('node:test')
const assert=require('node:assert/strict')
test('injected wallet connects, switches chain and disconnects without signing',async()=>{
  const {createConfig,http}=await import('wagmi')
  const {connect,disconnect,switchChain}=await import('wagmi/actions')
  const {injected}=await import('wagmi/connectors/injected')
  const {mainnet,sepolia}=await import('viem/chains')
  const {EventEmitter}=require('node:events')
  const provider=new EventEmitter()
  const account='0x1111111111111111111111111111111111111111'
  let id='0x1'
  provider.request=async({method,params})=>{
    switch(method){
      case 'eth_requestAccounts':case 'eth_accounts':return [account]
      case 'eth_chainId':return id
      case 'wallet_switchEthereumChain':
        id=params[0].chainId
        provider.emit('chainChanged',id)
        return null
      case 'wallet_revokePermissions':return null
      default:throw Error(method)
    }
  }
  const config=createConfig({chains:[mainnet,sepolia],storage:null,
    connectors:[injected({target:{id:'test',name:'Test',provider}})],
    transports:{1:http(),[sepolia.id]:http()}})
  globalThis.window={ethereum:provider}
  const result=await connect(config,{connector:config.connectors[0]})
  assert.equal(result.accounts[0],account)
  assert.equal(config.state.status,'connected')
  await switchChain(config,{chainId:sepolia.id})
  assert.equal(Number(id),sepolia.id)
  assert.equal(config.state.chainId,sepolia.id)
  await disconnect(config)
  assert.equal(config.state.status,'disconnected')
})
