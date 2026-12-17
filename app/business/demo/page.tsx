import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
export const dynamic='force-dynamic';
import { BusinessDemo } from './business-demo';
export const metadata: Metadata = { title:'Business Platform Demo | Skills Connect Pro', robots:{ index:false, follow:false } };
export default function DemoPage(){if(process.env.VERCEL_ENV!=='preview'&&process.env.NODE_ENV!=='development')redirect('/business');return <BusinessDemo />;}
