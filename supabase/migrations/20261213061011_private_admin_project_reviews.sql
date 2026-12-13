create table public.admin_project_reviews (
 project_id uuid primary key references public.projects(id) on delete cascade,
 classification text not null check (classification in ('genuine','test','demo','unclassified')),
 fulfilment_verified boolean not null default false,
 review_note text not null check (char_length(trim(review_note)) between 10 and 500),
 reviewed_at timestamptz not null default now(),
 check (not fulfilment_verified or classification='genuine')
);
alter table public.admin_project_reviews enable row level security;
revoke all on table public.admin_project_reviews from public,anon,authenticated;
grant select,insert,update on table public.admin_project_reviews to service_role;
