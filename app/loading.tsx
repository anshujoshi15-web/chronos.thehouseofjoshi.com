export default function Loading(){
  return <div className="grid min-h-screen place-content-center" role="status">
    <img className="mx-auto" src="/hoj-chronos.png" width="90" height="90" alt=""/>
    <p className="waiting eyebrow mt-4">Loading Chronos</p>
  </div>
}
