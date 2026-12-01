import { useRef, useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import { Button } from '../ui';
import { ReviewForm } from './ReviewPrompt';
import { completePostWithReview, getCompletionTargets, type ReviewTarget } from '../../services/reviews';
import type { PostRow } from '../../types/database';
import { theme } from '../../constants/theme';

type Target = ReviewTarget & { name: string };
export function CompletePostAction({ postId, target, onCompleted }: {
  postId: string; target?: Target; onCompleted: (post: PostRow) => void;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Target | null>(null);
  const [targets, setTargets] = useState<Target[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const start = async () => {
    if (pending.current) return;
    setError('');
    if (target) { setSelected(target); setOpen(true); return; }
    pending.current = true; setBusy(true);
    try {
      const choices = await getCompletionTargets(postId);
      setTargets(choices); setSelected(choices.length === 1 ? choices[0] : null); setOpen(true);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load exchange participants.'); }
    finally { pending.current = false; setBusy(false); }
  };
  return <View style={{ gap: 8 }}>
    <Button label="Mark as complete" loading={busy} onPress={() => { void start(); }} />
    {!!error && <Text accessibilityRole="alert" style={{ color: theme.colors.error }}>{error}</Text>}
    {open && selected ? <ReviewForm key={`${selected.postId}:${selected.revieweeId}`} name={selected.name} target={selected}
      onCancel={() => setOpen(false)} onSubmitted={() => {}}
      onComplete={async (rating, comment) => {
        const updated = await completePostWithReview(selected, rating, comment);
        setOpen(false); onCompleted(updated);
      }} /> : <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: 'rgba(23,10,28,0.35)' }}>
        <View accessibilityViewIsModal style={{ width: '100%', maxWidth: 460, maxHeight: '90%', padding: 20, borderRadius: 12, backgroundColor: theme.colors.surface }}>
          <ScrollView contentContainerStyle={{ gap: 12 }}>
            <Text accessibilityRole="header" style={theme.typography.heading}>Who completed this exchange?</Text>
            <Text style={theme.typography.body}>{targets.length ? 'Choose the student to review. A rating and written review are required before completion.' : 'To complete this post, first exchange messages with the student who helped you in a chat linked to this post. You can then publish a rating and review.'}</Text>
            {targets.map(choice => <Button key={choice.conversationId} label={choice.name} variant="secondary" onPress={() => setSelected(choice)} />)}
            <Button label="Cancel" variant="secondary" onPress={() => setOpen(false)} />
          </ScrollView>
        </View>
      </View>
    </Modal>}
  </View>;
}
