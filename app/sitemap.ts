import { MetadataRoute } from 'next';
import {LOCAL_SERVICES,localPath} from '@/services/localServiceCatalog';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = 'https://www.skillsconnectpro.co.za';

  return [
    {
      url: `${baseUrl}`,
      changeFrequency: 'weekly',
      priority: 1,
    },
    {
      url: `${baseUrl}/assistant`,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/get-help`,
      changeFrequency: 'weekly',
      priority: 0.85,
    },
    {
      url: `${baseUrl}/browse-providers`,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/join`,
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    { url: `${baseUrl}/business`, changeFrequency: 'monthly', priority: 0.8 },
    {url:baseUrl+'/services',changeFrequency:'weekly',priority:0.85},
    ...LOCAL_SERVICES.map(s=>({url:baseUrl+localPath(s),changeFrequency:'weekly' as const,priority:0.75})),
  ];
}
