import type {MetadataRoute} from 'next';
export default function robots():MetadataRoute.Robots{return {rules:{userAgent:'*',allow:'/',disallow:['/api/','/admin-dashboard','/marketplace-admin','/project/','/provider-opportunity/','/artisan-business','/my-projects','/customer-payment-result','/customer-checkout','/auth/']},sitemap:'https://www.skillsconnectpro.co.za/sitemap.xml'};}
