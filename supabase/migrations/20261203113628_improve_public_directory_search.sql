-- Preserve anonymous row visibility and category filters. Match the words customers
-- type against the published business name, trade and area before counting or paging.
create or replace function public.public_directory_matches(
  search_text text, service_categories text[], search_categories text[]
)
returns table(id integer, verified boolean, marketplace_review_count integer)
language sql stable security invoker set search_path = '' as $$
  with terms as (
    select regexp_split_to_array(
      trim(regexp_replace(lower(coalesce(search_text, '')), '[^[:alnum:]]+', ' ', 'g')),
      ' +'
    ) as words
  )
  select a.id, a.verified, a.marketplace_review_count
  from public.artisans a
  cross join terms
  cross join lateral (
    select lower(concat_ws(' ', a.name, a.first_name, a.last_name, a.category, a.location)) as searchable
  ) p
  where a.status = 'active'
    and (service_categories is null or a.category = any(service_categories))
    and (trim(coalesce(search_text, '')) = ''
      or strpos(p.searchable, lower(search_text)) > 0
      or a.category = any(search_categories)
      or (terms.words <> array[''] and not exists (
        select 1 from unnest(terms.words) as term(word)
        where term.word <> 'and'
          and not exists (
            select 1
            from regexp_split_to_table(p.searchable, '[^[:alnum:]]+') as part(word)
            where part.word = term.word
               or (length(term.word) >= 3 and starts_with(part.word, term.word))
          )
      ) and exists (select 1 from unnest(terms.words) as term(word) where term.word not in ('', 'and')))
    );
$$;
