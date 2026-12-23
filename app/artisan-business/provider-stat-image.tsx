'use client';

import Image, { type ImageProps } from 'next/image';
import { useState } from 'react';
import { BriefcaseBusiness, CalendarDays, Send, Wrench } from 'lucide-react';

export function ProviderStatImage(props:ImageProps) {
  const [failed, setFailed] = useState(false);
  if (!failed) return <Image {...props} alt={props.alt} onError={()=>setFailed(true)} />;
  const src = String(props.src);
  const Icon = src.endsWith('/documents.webp') ? Send : src.endsWith('/rent.webp') ? CalendarDays
    : src.endsWith('/maintenance.webp') ? Wrench : BriefcaseBusiness;
  return <Icon aria-hidden size={24} color="#ffcf67" />;
}
