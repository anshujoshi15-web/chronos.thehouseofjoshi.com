import {guides} from '../guides'
import {notFound} from 'next/navigation'

export const dynamicParams = false
export function generateStaticParams(){
  return Object.keys(guides).map(slug=>({slug}))
}
type Props = {params:Promise<{slug:string}>}
async function guideFor({params}:Props){
  const {slug}=await params
  if(!Object.prototype.hasOwnProperty.call(guides,slug)) notFound()
  return guides[slug as keyof typeof guides]
}
export async function generateMetadata(props:Props){
  const guide=await guideFor(props)
  return {title:guide.title+' | Joshi Chronos',description:guide.intro}
}
export default async function Guide(props:Props){
  const {title,intro,sections,action}=await guideFor(props)
  return <main className="max-w-5xl mx-auto px-5 md:px-10 py-7">
    <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-5">
      <a href="/" className="flex items-center gap-3"><img src="/hoj-chronos.png" width="48" height="48" alt=""/><span className="brand">JOSHI <span className="gold">CHRONOS</span></span></a>
      <a className="secondary" href="/">Vault dashboard →</a>
    </header>
    <article className="guide mx-auto max-w-3xl">
      <p className="eyebrow">The House of Joshi &nbsp; ◆ &nbsp; Chronos</p>
      <h1>{title}</h1>
      <p className="intro">{intro}</p>
      {sections.map(([heading,body])=><section key={heading}><h2>{heading}</h2><p>{body}</p></section>)}
      <a className="action inline-block mt-3" href={action[1]}>{action[0]}</a>
    </article>
  </main>
}
