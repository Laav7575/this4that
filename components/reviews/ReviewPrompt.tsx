import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Input } from '../ui';
import { theme } from '../../constants/theme';
import { reviewContext, submitReview, type ReviewTarget } from '../../services/reviews';
import type { ReviewRow } from '../../types/database';

export function ReviewPrompt({ conversationId, postId, revieweeId, reviewerId, name, refreshKey, onProfile, autoOpen = false }: ReviewTarget & {
  reviewerId: string; name: string; refreshKey?: string; autoOpen?: boolean; onProfile: () => void;
}) {
  const [state, setState] = useState<{ loading: boolean; eligible: boolean; existing: ReviewRow | null; error: string }>({ loading: true, eligible: false, existing: null, error: '' });
  const [open, setOpen] = useState(false);
  const [retry, setRetry] = useState(0);
  const generation = useRef(0);
  const prompted = useRef(false);
  useFocusEffect(useCallback(() => {
    const version = ++generation.current;
    let active = true;
    const load = async () => {
      try {
        const result = await reviewContext({ conversationId, postId, revieweeId }, reviewerId);
        if (active && generation.current === version) {
          setState({ ...result, loading: false, error: '' });
          if (autoOpen && result.eligible && !result.existing && !prompted.current) {
            prompted.current = true;
            setOpen(true);
          }
        }
      } catch (e) { if (active && generation.current === version) setState({ loading: false, eligible: false, existing: null, error: e instanceof Error ? e.message : 'Could not load review options.' }); }
    };
    void load();
    return () => { active = false; };
  }, [conversationId, postId, revieweeId, reviewerId, refreshKey, retry, autoOpen]));
  return <View style={styles.prompt}>
    {state.loading ? <ActivityIndicator accessibilityLabel="Loading review options" /> : state.error ? <>
      <Text accessibilityRole="alert" style={styles.error}>{state.error}</Text>
      <Button label="Retry reviews" variant="secondary" onPress={() => setRetry(n => n + 1)} />
    </> : state.existing ? <>
      <Text style={styles.body}>You rated {name} {state.existing.rating}/5 ★</Text>
      <Button label="View profile reviews" variant="secondary" onPress={onProfile} />
    </> : state.eligible ? <>
      <Text style={styles.body}>{autoOpen ? `${name} completed this exchange. Your rating and review are still needed.` : `Post completed. How was your exchange with ${name}?`}</Text>
      <Button label={autoOpen ? "Rate your exchange" : "Leave a review"} onPress={() => setOpen(true)} />
    </> : <Text style={styles.caption}>Reviews unlock after both students have sent a message about a completed post.</Text>}
    {open && <ReviewForm name={name} target={{ conversationId, postId, revieweeId }} onCancel={() => setOpen(false)} onSubmitted={review => {
      generation.current += 1;
      setState({ loading: false, eligible: true, existing: review, error: '' }); setOpen(false);
    }} />}
  </View>;
}
export function ReviewForm({ name, target, onCancel, onSubmitted, onComplete }: { onComplete?: (rating: number, comment: string) => Promise<void>; name: string; target: ReviewTarget; onCancel: () => void; onSubmitted: (review: ReviewRow) => void }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const publish = async () => {
    if (pending.current || !rating || !comment.trim()) return;
    pending.current = true; setBusy(true); setError('');
    try { if (onComplete) await onComplete(rating, comment); else onSubmitted(await submitReview(target, rating, comment)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not publish your review. Please try again.'); }
    finally { pending.current = false; setBusy(false); }
  };
  return <Modal transparent visible animationType="fade" onRequestClose={() => { if (!pending.current) onCancel(); }}>
    <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View accessibilityViewIsModal style={styles.card}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
          <Text accessibilityRole="header" style={styles.heading}>Review {name}</Text>
          <Text style={styles.body}>{onComplete ? 'A rating and written review are required to complete this post. Cancel to keep it active.' : 'How was your exchange?'}</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel="Rating" style={styles.stars}>
            {[1, 2, 3, 4, 5].map(value => <Pressable key={value} accessibilityRole="radio" accessibilityLabel={`${value} ${value === 1 ? 'star' : 'stars'}`}
              accessibilityState={{ checked: rating === value, disabled: busy }} disabled={busy} onPress={() => setRating(value)} style={styles.starButton}>
              <Text style={[styles.star, { color: value <= rating ? theme.colors.success : theme.colors.muted }]}>{value <= rating ? '★' : '☆'}</Text>
            </Pressable>)}
          </View>
          <Text accessibilityLiveRegion="polite" style={styles.caption}>{rating ? `${rating} out of 5 stars` : 'Choose a rating'}</Text>
          <Input label="Written review (required)" placeholder="What went well? What could be better?" multiline maxLength={1000}
            value={comment} onChangeText={setComment} editable={!busy} style={styles.input} textAlignVertical="top" />
          <Text style={styles.caption}>{comment.length}/1000</Text>
          <Text style={styles.caption}>Your name, rating, and review will appear on their profile for other signed-in students. Published reviews cannot be edited. Keep feedback respectful and leave out private information.</Text>
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <Button label={onComplete ? "Publish review & complete" : "Publish review"} disabled={!rating || !comment.trim()} loading={busy} onPress={() => { void publish(); }} />
          <Button label="Cancel" variant="secondary" disabled={busy} onPress={onCancel} />
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}
const styles = StyleSheet.create({
  prompt: { padding: 12, marginBottom: 12, gap: 8, borderRadius: 8, backgroundColor: theme.colors.successSurface },
  body: { ...theme.typography.body, color: theme.colors.body }, caption: { ...theme.typography.caption, color: theme.colors.muted },
  error: { ...theme.typography.body, color: theme.colors.error }, heading: { ...theme.typography.heading, color: theme.colors.text },
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(23,10,28,0.35)', padding: 20 },
  card: { width: '100%', maxWidth: 460, maxHeight: '90%', borderRadius: 12, backgroundColor: theme.colors.surface },
  form: { padding: 20, gap: 12 }, stars: { flexDirection: 'row', gap: 4 }, starButton: { width: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  star: { fontSize: 32 }, input: { minHeight: 110 },
});
