begin;
create function public.can_review_exchange(p_conversation_id uuid, p_post_id uuid, p_reviewee_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_student() and auth.uid() <> p_reviewee_id
    and exists(select 1 from public.posts p where p.id = p_post_id
      and p.author_id in (auth.uid(), p_reviewee_id))
    and exists(select 1 from public.conversation_participants where conversation_id = p_conversation_id and user_id = auth.uid())
    and exists(select 1 from public.conversation_participants where conversation_id = p_conversation_id and user_id = p_reviewee_id)
    and (select count(*) from public.conversation_participants where conversation_id = p_conversation_id) = 2
    and (exists(select 1 from public.conversations where id = p_conversation_id and related_post_id = p_post_id)
      or exists(select 1 from public.messages where conversation_id = p_conversation_id and post_id = p_post_id))
    and exists(select 1 from public.messages where conversation_id = p_conversation_id and sender_id = auth.uid() and post_id is null)
    and exists(select 1 from public.messages where conversation_id = p_conversation_id and sender_id = p_reviewee_id and post_id is null);
$$;
create function public.get_completion_targets(p_post_id uuid)
returns table(conversation_id uuid, reviewee_id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select c.id, p.id, p.name from public.conversations c
  join public.conversation_participants cp on cp.conversation_id = c.id
  join public.profiles p on p.id = cp.user_id
  where exists(select 1 from public.posts where id = p_post_id and author_id = auth.uid())
    and public.can_review_exchange(c.id, p_post_id, p.id);
$$;
create function public.complete_post_with_review(p_conversation_id uuid, p_post_id uuid, p_reviewee_id uuid, p_rating integer, p_comment text)
returns public.posts language plpgsql security definer set search_path = '' as $$
declare result public.posts;
begin
  if not private.is_student() then raise exception 'Confirmed Waterloo account required' using errcode = '42501'; end if;
  select * into result from public.posts where id = p_post_id and author_id = auth.uid() for update;
  if not found then raise exception 'Only the post owner can complete it' using errcode = '42501'; end if;
  if p_rating is null or p_rating not between 1 and 5 or btrim(coalesce(p_comment, '')) = '' or char_length(p_comment) > 1000 then
    raise exception 'Choose 1–5 stars and write a review (up to 1000 characters).' using errcode = '22023';
  end if;
  update public.posts set completed_at = coalesce(completed_at, now()) where id = p_post_id returning * into result;
  -- Any review failure rolls the completion back in this same transaction.
  perform public.submit_review(p_conversation_id, p_post_id, p_reviewee_id, p_rating, p_comment);
  return result;
end;
$$;
create or replace function public.set_post_completed(target_id uuid, completed boolean) returns public.posts
language plpgsql security definer set search_path = '' as $$
declare result public.posts;
begin
  if not private.is_student() then raise exception 'Confirmed Waterloo account required' using errcode = '42501'; end if;
  if completed is distinct from false then
    raise exception 'Complete this post by publishing a rating and review.' using errcode = '22023';
  end if;
  update public.posts set completed_at = null where id = target_id and author_id = auth.uid() returning * into result;
  if not found then raise exception 'Only the post owner can change its status' using errcode = '42501'; end if;
  return result;
end;
$$;
revoke all on function public.can_review_exchange(uuid,uuid,uuid), public.get_completion_targets(uuid), public.complete_post_with_review(uuid,uuid,uuid,integer,text) from public, anon;
grant execute on function public.get_completion_targets(uuid), public.complete_post_with_review(uuid,uuid,uuid,integer,text) to authenticated;
commit;
