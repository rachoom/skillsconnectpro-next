import Image from 'next/image';
import {assistantAvatar} from '@/services/assistantIdentity.mjs';
export function ThaboAvatar({size=48,className='',priority=false}:{size?:number;className?:string;priority?:boolean}){
 return <Image src={assistantAvatar} alt="" aria-hidden="true" width={size} height={size} priority={priority} unoptimized className={className} style={{display:'block',width:'100%',height:'100%',objectFit:'contain',borderRadius:'inherit'}}/>;
}
