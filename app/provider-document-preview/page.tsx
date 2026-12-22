import {notFound} from 'next/navigation';
import Demo from './demo';
import '../artisan-business/tools/suite.css';
export const dynamic='force-dynamic';
export default function Page(){if(process.env.VERCEL_ENV!=='preview')notFound();return <Demo/>;}
