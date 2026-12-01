import { useCallback, useRef, useState } from 'react';
import { useFocusEffect, router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Card } from '../ui';
import { theme } from '../../constants/theme';
import { getProfileReviews, type ReviewItem } from '../../services/reviews';

export function ProfileReviews({ userId }: { userId: string }) {
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [count, setCount] = useState(0);
  const [average, setAverage] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const active = useRef(false);
  const version = useRef(0);
  const busy = useRef(false);
  const load = useCallback(async (offset: number) => {
    if (busy.current) return;
    busy.current = true;
    const request = ++version.current;
    setLoading(true); setError('');
    try {
      const result = await getProfileReviews(userId, offset);
      if (!active.current || request !== version.current) return;
      setItems(current => offset ? [...new Map([...current, ...result.items].map(item => [item.id, item])).values()] : result.items);
      setCount(result.count); setAverage(result.average);
    } catch (e) { if (active.current && request === version.current) setError(e instanceof Error ? e.message : 'Could not load reviews.'); }
    finally { if (request === version.current) { busy.current = false; if (active.current) setLoading(false); } }
  }, [userId]);
  useFocusEffect(useCallback(() => {
    active.current = true; busy.current = false;
    void load(0);
    return () => { active.current = false; version.current += 1; };
  }, [load]));
  return <Card>
    <Text accessibilityRole="header" style={styles.heading}>Ratings & reviews</Text>
    {!loading && !error && <Text style={styles.summary}>{count && average !== null ? `★ ${average.toFixed(1)} / 5 · ${count} ${count === 1 ? 'review' : 'reviews'}` : 'No reviews yet'}</Text>}
    {!loading && !error && !count && <Text style={styles.caption}>Reviews from completed posts will appear here.</Text>}
    {items.map(review => <View key={review.id} style={styles.review}>
      <View style={styles.row}>
        <Pressable accessibilityRole="link" accessibilityLabel={`View ${review.reviewerName}'s profile`}
          onPress={() => router.push({ pathname: '/user/[id]', params: { id: review.reviewer_id } })} style={styles.authorLink}>
          <Text style={styles.author}>{review.reviewerName}</Text>
        </Pressable>
        <Text accessibilityLabel={`${review.rating} out of 5 stars`} style={styles.rating}>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</Text>
      </View>
      <Text style={styles.caption}>{new Date(review.created_at).toLocaleDateString()} · {review.post_title}</Text>
      {!!review.comment && <Text style={styles.body}>{review.comment}</Text>}
    </View>)}
    {loading && <ActivityIndicator accessibilityLabel="Loading reviews" color={theme.colors.primary} />}
    {!!error && <><Text accessibilityRole="alert" style={styles.error}>{error}</Text><Button label="Retry reviews" variant="secondary" onPress={() => { void load(0); }} /></>}
    {!loading && !error && items.length < count && <Button label="Load more reviews" variant="secondary" onPress={() => { void load(items.length); }} />}
  </Card>;
}
const styles = StyleSheet.create({
  heading: { ...theme.typography.heading, color: theme.colors.text }, summary: { ...theme.typography.body, fontFamily: theme.typography.semibold, color: theme.colors.text },
  caption: { ...theme.typography.caption, color: theme.colors.muted }, body: { ...theme.typography.body, color: theme.colors.body },
  error: { ...theme.typography.body, color: theme.colors.error }, review: { borderTopWidth: 1, borderTopColor: theme.colors.border, paddingTop: 12, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }, authorLink: { minHeight: 44, justifyContent: 'center' },
  author: { ...theme.typography.label, color: theme.colors.success }, rating: { fontSize: 18, color: theme.colors.success },
});
