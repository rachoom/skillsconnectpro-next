import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {PropertyExperienceReview} from './review';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'SCP Property Management | Interactive Design Preview',robots:{index:false,follow:false}};
export default function PropertyHeaderPreview(){
 if(process.env.VERCEL_ENV==='production')notFound();
 return <PropertyExperienceReview/>;
}
