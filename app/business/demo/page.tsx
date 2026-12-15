import type { Metadata } from 'next';
import { BusinessDemo } from './business-demo';
export const metadata: Metadata = { title:'Business Platform Demo | Skills Connect Pro', robots:{ index:false, follow:false } };
export default function DemoPage(){return <BusinessDemo />;}
