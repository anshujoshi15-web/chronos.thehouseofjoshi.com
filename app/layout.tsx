import Footer from "./Footer"
import './globals.css'
import Providers from './providers'

const title = 'Joshi Chronos | The House of Joshi'
const description = 'A self-custody legacy vault for digital assets with heartbeat check-ins and a designated beneficiary.'
const images = ['/chronos-social.png']
export const metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://127.0.0.1:3000'),
  title, description,
  icons: { icon: '/hoj-chronos.png', apple: '/hoj-chronos.png' },
  openGraph: { title, description, images, type: 'website' },
  twitter: { card: 'summary_large_image', title, description, images }
}
export default function Layout({children}:{children:React.ReactNode}){
  return <html lang="en"><body><Providers>{children}</Providers><Footer/></body></html>
}
