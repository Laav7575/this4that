begin;
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  post_id uuid references public.posts(id) on delete set null,
  conversation_id uuid references public.conversations(id) on delete set null,
  reviewer_id uuid not null references public.profiles(id) on delete cascade,
  reviewee_id uuid not null references public.profiles(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 1000),
  post_title text not null,
  created_at timestamptz not null default now(),
  check (reviewer_id <> reviewee_id),
  unique (post_id, reviewer_id, reviewee_id)
);
create index reviews_profile on public.reviews(reviewee_id, created_at desc, id desc);
alter table public.reviews enable row level security;
revoke all on public.reviews from anon, authenticated;
grant select on public.reviews to authenticated;
create policy reviews_read on public.reviews for select to authenticated using (private.is_student());

create function public.can_review(p_conversation_id uuid, p_post_id uuid, p_reviewee_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_student() and auth.uid() <> p_reviewee_id
    and exists(select 1 from public.posts p where p.id = p_post_id and p.completed_at is not null
      and p.author_id in (auth.uid(), p_reviewee_id))
    and exists(select 1 from public.conversation_participants where conversation_id = p_conversation_id and user_id = auth.uid())
    and exists(select 1 from public.conversation_participants where conversation_id = p_conversation_id and user_id = p_reviewee_id)
    and (select count(*) from public.conversation_participants where conversation_id = p_conversation_id) = 2
    and (exists(select 1 from public.conversations where id = p_conversation_id and related_post_id = p_post_id)
      or exists(select 1 from public.messages where conversation_id = p_conversation_id and post_id = p_post_id))
    and exists(select 1 from public.messages where conversation_id = p_conversation_id and sender_id = auth.uid() and post_id is null)
    and exists(select 1 from public.messages where conversation_id = p_conversation_id and sender_id = p_reviewee_id and post_id is null);
$$;

create function public.submit_review(p_conversation_id uuid, p_post_id uuid, p_reviewee_id uuid, p_rating integer, p_comment text default '')
returns public.reviews language plpgsql security definer set search_path = '' as $$
declare result public.reviews; title text;
begin
  -- Lock completion against reopen/delete while checking and recording the review.
  select post.title into title from public.posts post where id = p_post_id for update;
  if public.can_review(p_conversation_id, p_post_id, p_reviewee_id) is not true then
    raise exception 'Reviews require a completed post and a linked conversation where both students have sent a message.' using errcode = '42501';
  end if;
  if p_rating is null or p_rating not between 1 and 5 or btrim(coalesce(p_comment, '')) = '' or char_length(coalesce(p_comment, '')) > 1000 then
    raise exception 'Choose 1–5 stars and keep the review within 1000 characters.' using errcode = '22023';
  end if;
  insert into public.reviews(post_id, conversation_id, reviewer_id, reviewee_id, rating, comment, post_title)
    values(p_post_id, p_conversation_id, auth.uid(), p_reviewee_id, p_rating, btrim(coalesce(p_comment, '')), title)
    on conflict (post_id, reviewer_id, reviewee_id) do nothing returning * into result;
  -- A retry after a lost response returns the original; it never overwrites a review.
  if result.id is null then
    select * into result from public.reviews where post_id = p_post_id and reviewer_id = auth.uid() and reviewee_id = p_reviewee_id;
  end if;
  return result;
end;
$$;

create function public.get_review_summary(p_user_id uuid)
returns table(review_count bigint, average_rating numeric)
language sql stable security invoker set search_path = '' as $$
  select count(*), round(avg(rating), 1) from public.reviews where reviewee_id = p_user_id;
$$;
revoke all on function public.can_review(uuid, uuid, uuid), public.submit_review(uuid, uuid, uuid, integer, text), public.get_review_summary(uuid) from public, anon;
grant execute on function public.can_review(uuid, uuid, uuid), public.submit_review(uuid, uuid, uuid, integer, text), public.get_review_summary(uuid) to authenticated;
commit;
