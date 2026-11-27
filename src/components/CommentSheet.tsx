import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { timeAgo } from './ActivityCard';
import { addComment, commentsFor } from '../lib/api';
import type { ActivityComment } from '../lib/types';

const MAX_COMMENT_LENGTH = 500; // mirrors the DB check on activity_comments

// Bottom sheet: comments for one activity. List + input; the 500-char cap
// is enforced client-side (maxLength + a guard in addComment) to mirror the
// DB check. Comment author names are not renderable cross-user (profiles
// SELECT is owner-only under RLS), so other users show as "Recycler".
export default function CommentSheet({
  activityId,
  visible,
  currentUserId,
  onClose,
  onCommentAdded,
}: {
  activityId: string;
  visible: boolean;
  currentUserId: string | null;
  onClose: () => void;
  onCommentAdded: () => void;
}) {
  const [comments, setComments] = useState<ActivityComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await commentsFor(activityId);
      setComments(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load comments');
    } finally {
      setLoading(false);
    }
  }, [activityId]);

  useEffect(() => {
    if (visible) {
      setComments([]);
      setBody('');
      void load();
    }
  }, [visible, load]);

  const send = async () => {
    const trimmed = body.trim();
    if (trimmed.length < 1 || trimmed.length > MAX_COMMENT_LENGTH || busy) return;
    setBusy(true);
    setError(null);
    try {
      const comment = await addComment(activityId, trimmed);
      setComments((prev) => [...prev, comment]);
      setBody('');
      onCommentAdded();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not post the comment');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>Comments</Text>
            <Pressable onPress={onClose} hitSlop={12}>
              <Ionicons name="close" size={22} color="#71717a" />
            </Pressable>
          </View>

          {loading ? (
            <ActivityIndicator style={styles.spinner} />
          ) : (
            <FlatList
              data={comments}
              keyExtractor={(c) => c.id}
              style={styles.list}
              renderItem={({ item }) => (
                <View style={styles.comment}>
                  <Text style={styles.commentAuthor}>
                    {item.user_id === currentUserId ? 'You' : 'Recycler'}
                    <Text style={styles.commentTime}> · {timeAgo(item.created_at)}</Text>
                  </Text>
                  <Text style={styles.commentBody}>{item.body}</Text>
                </View>
              )}
              ListEmptyComponent={
                <Text style={styles.empty}>No comments yet. Be the first.</Text>
              }
            />
          )}

          {error && <Text style={styles.error}>{error}</Text>}

          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              placeholder="Add a comment..."
              value={body}
              onChangeText={setBody}
              maxLength={MAX_COMMENT_LENGTH}
              multiline
            />
            <Text style={styles.counter}>
              {body.length}/{MAX_COMMENT_LENGTH}
            </Text>
            <Pressable
              style={[styles.send, (busy || body.trim().length === 0) && styles.sendDisabled]}
              disabled={busy || body.trim().length === 0}
              onPress={() => {
                void send();
              }}
            >
              {busy ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Ionicons name="send" size={18} color="#ffffff" />
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  sheet: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 24,
    paddingBottom: 32,
    height: '70%',
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  list: {
    flexGrow: 0,
  },
  comment: {
    paddingVertical: 10,
    gap: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e4e4e7',
  },
  commentAuthor: {
    fontSize: 13,
    fontWeight: '700',
    color: '#18181b',
  },
  commentTime: {
    fontWeight: '400',
    color: '#71717a',
  },
  commentBody: {
    fontSize: 14,
    color: '#3f3f46',
  },
  empty: {
    color: '#71717a',
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 24,
  },
  spinner: {
    marginVertical: 24,
  },
  error: {
    color: '#dc2626',
    fontSize: 13,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#d4d4d8',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    maxHeight: 100,
  },
  counter: {
    fontSize: 11,
    color: '#71717a',
    alignSelf: 'center',
  },
  send: {
    backgroundColor: '#16a34a',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  sendDisabled: {
    opacity: 0.5,
  },
});
