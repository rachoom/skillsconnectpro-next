import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {BusinessVisualReview} from './visual-review';

export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Business Suite Visual Review | Skills Connect Pro',robots:{index:false,follow:false}};
export default async function VisualReviewPage({searchParams}:{searchParams:Promise<{frame?:string}>}){
 if(process.env.VERCEL_ENV!=='preview'&&process.env.NODE_ENV!=='development')notFound();
 const {frame}=await searchParams;
 return <BusinessVisualReview framed={frame==='1'}/>;
}
