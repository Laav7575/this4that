import { DEMO, DEMO_USER_ID } from '../lib/demo';
import { getSupabase } from '../lib/supabase';
import { getProfiles } from './backend';
import * as demo from './demoBackend';
import type { ReviewRow } from '../types/database';

export type ReviewItem = ReviewRow & { reviewerName: string };
export type ReviewTarget = { conversationId: string; postId: string; revieweeId: string };
const sampleReviews: ReviewRow[] = [{ id: 'demo-review', post_id: null, conversation_id: null,
  reviewer_id: 'jordan', reviewee_id: DEMO_USER_ID, rating: 5,
  comment: 'Alex was on time and a huge help carrying my desk. Thank you!', post_title: 'Help moving a desk',
  created_at: '2026-11-20T16:00:00.000Z' }];
function reviewError(error: { code?: string; message?: string }): Error {
  if (['PGRST202', 'PGRST205', '42P01', '42883'].includes(error.code ?? '')) {
    return new Error('Reviews are not available yet. Please try again after the review feature is enabled.');
  }
  return new Error(error.message || 'Could not load reviews. Please try again.');
}
const args = (target: ReviewTarget) => ({ p_conversation_id: target.conversationId, p_post_id: target.postId, p_reviewee_id: target.revieweeId });
export async function reviewContext(target: ReviewTarget, reviewerId: string) {
  if (DEMO) {
    const [post, conversation, participants, history] = await Promise.all([
      demo.getPost(target.postId), demo.getConversation(target.conversationId), demo.getParticipants(target.conversationId), demo.getMessages(target.conversationId, 0, 100),
    ]);
    const eligible = !!post?.completed_at && reviewerId === DEMO_USER_ID && target.revieweeId !== reviewerId
      && [reviewerId, target.revieweeId].includes(post.author_id) && participants.length === 2
      && [reviewerId, target.revieweeId].every(id => participants.some(p => p.user_id === id) && history.some(m => m.sender_id === id && !m.post_id))
      && (conversation?.related_post_id === post.id || history.some(m => m.post_id === post.id));
    return { eligible, existing: sampleReviews.find(r => r.post_id === target.postId && r.reviewer_id === reviewerId && r.reviewee_id === target.revieweeId) ?? null };
  }
  const client = getSupabase();
  const [eligibility, existing] = await Promise.all([
    client.rpc('can_review', args(target)),
    client.from('reviews').select('*').eq('post_id', target.postId).eq('reviewer_id', reviewerId).eq('reviewee_id', target.revieweeId).maybeSingle(),
  ]);
  if (eligibility.error) throw reviewError(eligibility.error);
  if (existing.error) throw reviewError(existing.error);
  return { eligible: eligibility.data, existing: existing.data };
}
export async function submitReview(target: ReviewTarget, rating: number, comment: string): Promise<ReviewRow> {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5 || !comment.trim() || comment.length > 1000) throw new Error('Choose 1–5 stars and keep your review within 1000 characters.');
  if (DEMO) {
    const { eligible, existing } = await reviewContext(target, DEMO_USER_ID);
    if (!eligible) throw new Error('Complete the linked post and exchange messages before reviewing.');
    if (existing) return existing;
    const post = await demo.getPost(target.postId);
    const row: ReviewRow = { id: `review-${Date.now()}`, post_id: target.postId, conversation_id: target.conversationId,
      reviewer_id: DEMO_USER_ID, reviewee_id: target.revieweeId, rating, comment: comment.trim(), post_title: post!.title, created_at: new Date().toISOString() };
    sampleReviews.push(row);
    return row;
  }
  const { data, error } = await getSupabase().rpc('submit_review', { ...args(target), p_rating: rating, p_comment: comment.trim() });
  if (error) throw reviewError(error);
  return data;
}
export async function getProfileReviews(userId: string, offset = 0) {
  let rows: ReviewRow[];
  let count: number;
  let average: number | null;
  if (DEMO) {
    const all = sampleReviews.filter(r => r.reviewee_id === userId).sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
    count = all.length; average = count ? all.reduce((sum, r) => sum + r.rating, 0) / count : null;
    rows = all.slice(offset, offset + 10);
  } else {
    const client = getSupabase();
    const [page, summary] = await Promise.all([
      client.from('reviews').select('*').eq('reviewee_id', userId).order('created_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + 9),
      client.rpc('get_review_summary', { p_user_id: userId }),
    ]);
    if (page.error) throw reviewError(page.error);
    if (summary.error) throw reviewError(summary.error);
    rows = page.data; count = Number(summary.data[0]?.review_count ?? 0); average = summary.data[0]?.average_rating == null ? null : Number(summary.data[0].average_rating);
  }
  const profiles = await getProfiles([...new Set(rows.map(r => r.reviewer_id))]);
  const items: ReviewItem[] = rows.map(r => ({ ...r, reviewerName: profiles.find(p => p.id === r.reviewer_id)?.name ?? 'Student' }));
  return { items, count, average };
}

export async function getCompletionTargets(postId: string) {
  if (!DEMO) {
    const { data, error } = await getSupabase().rpc('get_completion_targets', { p_post_id: postId });
    if (error) throw reviewError(error);
    return data.map(r => ({ conversationId: r.conversation_id, postId, revieweeId: r.reviewee_id, name: r.name }));
  }
  const targets: (ReviewTarget & { name: string })[] = [];
  const post = await demo.getPost(postId);
  if (post?.author_id !== DEMO_USER_ID) return targets;
  for (const conversation of await demo.getConversations(0, 10000)) {
    const participants = await demo.getParticipants(conversation.id);
    const history = await demo.getMessages(conversation.id, 0, 10000);
    if (participants.length !== 2 || !participants.some(p => p.user_id === DEMO_USER_ID)) continue;
    if (conversation.related_post_id !== postId && !history.some(m => m.post_id === postId)) continue;
    if (!participants.every(p => history.some(m => m.sender_id === p.user_id && !m.post_id))) continue;
    const other = participants.find(p => p.user_id !== DEMO_USER_ID)!;
    const profile = await demo.getProfile(other.user_id);
    if (profile) targets.push({ conversationId: conversation.id, postId, revieweeId: profile.id, name: profile.name });
  }
  return targets;
}
export async function completePostWithReview(target: ReviewTarget, rating: number, comment: string) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5 || !comment.trim() || comment.length > 1000) throw new Error('Choose a rating and write a review (up to 1000 characters).');
  if (!DEMO) {
    const { data, error } = await getSupabase().rpc('complete_post_with_review', { ...args(target), p_rating: rating, p_comment: comment.trim() });
    if (error) throw reviewError(error);
    return data;
  }
  const targets = await getCompletionTargets(target.postId);
  if (!targets.some(t => t.conversationId === target.conversationId && t.revieweeId === target.revieweeId)) throw new Error('Choose a linked conversation where both students have sent a message.');
  const post = await demo.getPost(target.postId);
  if (!sampleReviews.some(r => r.post_id === target.postId && r.reviewer_id === DEMO_USER_ID && r.reviewee_id === target.revieweeId)) {
    sampleReviews.push({ id: `review-${Date.now()}`, post_id: target.postId, conversation_id: target.conversationId,
      reviewer_id: DEMO_USER_ID, reviewee_id: target.revieweeId, rating, comment: comment.trim(), post_title: post!.title, created_at: new Date().toISOString() });
  }
  return demo.setPostCompleted(target.postId, true);
}
