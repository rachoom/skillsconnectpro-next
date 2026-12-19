import {ImageResponse} from 'next/og';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

export const alt='SCP Property Management — A brighter way to manage your properties';
export const size={width:1200,height:630};
export const contentType='image/png';

// The portrait-free photographic background is a public SCP marketing asset.
// It contains no customer records, so the social preview is safe to share.
export default async function Image(){
 const photo=await readFile(join(process.cwd(),'public/images/business/property-portfolio.webp'));
 const src='data:image/webp;base64,'+photo.toString('base64');
 return new ImageResponse(
  <div style={{width:1200,height:630,display:'flex',position:'relative',overflow:'hidden',backgroundColor:'#0a0907',color:'#fff3de',fontFamily:'Arial, sans-serif'}}>
   {/* eslint-disable-next-line @next/next/no-img-element */}
   <img src={src} alt="" width={885} height={630} style={{position:'absolute',right:0,top:0,width:885,height:630,objectFit:'cover',objectPosition:'center'}}/>
   <div style={{position:'absolute',inset:0,background:'linear-gradient(90deg,rgba(5,5,4,1) 0%,rgba(6,6,5,.98) 30%,rgba(6,6,5,.88) 50%,rgba(6,6,5,.42) 75%,rgba(6,6,5,.24) 100%)',display:'flex'}}/>
   <div style={{position:'absolute',left:0,top:0,width:15,height:630,background:'#f5ce3d'}}/>
   <div style={{position:'relative',display:'flex',flexDirection:'column',justifyContent:'center',alignItems:'flex-start',paddingLeft:82,paddingRight:50,width:900,height:630}}>
    <div style={{display:'flex',fontSize:25,fontWeight:800,color:'#eac575',letterSpacing:3,marginBottom:35}}>SKILLS CONNECT PRO</div>
    <div style={{display:'flex',fontSize:71,fontWeight:800,lineHeight:1.08,maxWidth:760,letterSpacing:-2}}>Property</div>
    <div style={{display:'flex',fontSize:71,fontWeight:800,lineHeight:1.08,maxWidth:760,letterSpacing:-2,color:'#ffdf53'}}>Management.</div>
    <div style={{display:'flex',marginTop:29,fontSize:29,color:'#f6ead3',maxWidth:700,lineHeight:1.35}}>Your properties. Your tenants.</div>
    <div style={{display:'flex',marginTop:8,fontSize:29,color:'#f6ead3',maxWidth:700,lineHeight:1.35}}>One connected workspace.</div>
    <div style={{display:'flex',marginTop:37,padding:'13px 21px',border:'1px solid #cfad68',borderRadius:10,color:'#fff0c7',fontSize:23}}>PRIVATE · PERSONALISED · SECURE</div>
   </div>
  </div>,size
 );
}
