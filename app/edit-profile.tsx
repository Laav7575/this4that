import { useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Screen } from '../components/Screen';
import { Button, Input } from '../components/ui';
import { theme } from '../constants/theme';
import { createMyProfile, getProfile, updateMyProfile } from '../services/backend';
import { getMyAuthInfo } from '../services/profileData';
import { ProfilePromptContext } from '../lib/onboarding';

const parseSkills = (text: string) =>
  Array.from(new Set(text.split(',').map(s => s.trim()).filter(Boolean))).slice(0, 20);

function ProfilePromptShell({ children }: PropsWithChildren) {
  return (
    <View style={styles.promptOverlay}>
      <BlurView
        intensity={42}
        tint="light"
        blurMethod={Platform.OS === 'android' ? 'dimezisBlurViewSdk31Plus' : undefined}
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="none" style={styles.promptScrim} />
      <KeyboardAvoidingView
        style={styles.promptKeyboard}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.promptViewport}
          keyboardShouldPersistTaps="handled"
        >
          <View accessibilityViewIsModal style={styles.promptCard}>
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

export default function EditProfile() {
  const finishProfilePrompt = useContext(ProfilePromptContext);
  const { prompt } = useLocalSearchParams<{ prompt?: string }>();
  const setupPrompt = prompt === '1';
  const [loading, setLoading] = useState(true);
  const [exists, setExists] = useState(false);
  const [name, setName] = useState('');
  const [program, setProgram] = useState('');
  const [location, setLocation] = useState('');
  const [bio, setBio] = useState('');
  const [skills, setSkills] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [fieldError, setFieldError] = useState<{
    name?: string;
    program?: string;
    location?: string;
    bio?: string;
    skills?: string;
  }>({});

  useEffect(() => {
    (async () => {
      try {
        const me = await getMyAuthInfo();
        if (!me.id) {
          router.replace('/login');
          return;
        }
        const profile = await getProfile(me.id);
        setExists(!!profile);
        setName(profile?.name ?? me.name ?? '');
        setProgram(profile?.program ?? '');
        setLocation(profile?.location ?? '');
        setBio(profile?.bio ?? '');
        setSkills((profile?.skills ?? []).join(', '));
      } catch (e) {
        setError(
          e instanceof Error ? e.message : 'Could not load your profile.',
        );
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const save = async () => {
    const problems: typeof fieldError = {};
    if (!name.trim()) problems.name = 'Name is required.';
    else if (name.trim().length > 100)
      problems.name = 'Name must be 100 characters or fewer.';
    if (bio.length > 2000)
      problems.bio = 'Bio must be 2000 characters or fewer.';
    setFieldError(problems);
    if (Object.keys(problems).length) return;
    setSaving(true);
    setError(undefined);
    const input = {
      name: name.trim(),
      program: program.trim(),
      location: location.trim(),
      bio: bio.trim(),
      skills: parseSkills(skills),
    };
    try {
      if (exists) await updateMyProfile(input);
      else await createMyProfile(input);
      if (setupPrompt) {
        if (!finishProfilePrompt) throw new Error('Could not finish profile setup. Restart the application and try again.');
        await finishProfilePrompt('saved');
        router.back();
      } else {
        router.back();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Try again.');
      setSaving(false);
    }
  };

  const stackOptions = setupPrompt
    ? {
        title: 'Add profile details',
        headerShown: false,
        presentation: 'transparentModal' as const,
        animation: 'fade' as const,
        contentStyle: { backgroundColor: 'transparent' },
        gestureEnabled: false,
      }
    : { title: 'Edit Profile' };

  if (loading) {
    const loadingContent = (
      <ActivityIndicator
        accessibilityLabel="Loading"
        style={{ marginTop: theme.spacing.xxxl }}
      />
    );
    return (
      <>
        <Stack.Screen options={stackOptions} />
        {setupPrompt
          ? <ProfilePromptShell>{loadingContent}</ProfilePromptShell>
          : <Screen>{loadingContent}</Screen>}
      </>
    );
  }

  const content = <>
      {setupPrompt && (
        <View style={styles.promptHeader}>
          <Text accessibilityRole="header" style={styles.promptTitle}>Add profile details</Text>
          <Text style={styles.promptDescription}>
            Please enter your full name.
          </Text>
        </View>
      )}
      <View style={setupPrompt ? styles.promptFields : undefined}>
      <Input
        label="Full name"
        value={name}
        onChangeText={setName}
        error={fieldError.name}
        autoCapitalize="words"
        maxLength={100}
      />
      <Input
        label="Program"
        value={program}
        onChangeText={setProgram}
        error={fieldError.program}
        placeholder="e.g. Mathematics"
      />
      <Input
        label="Location"
        value={location}
        onChangeText={setLocation}
        error={fieldError.location}
        placeholder="e.g. Uptown Waterloo"
        maxLength={100}
      />
      <Input
        label="Bio"
        value={bio}
        onChangeText={setBio}
        error={fieldError.bio}
        multiline
        numberOfLines={4}
        style={{ minHeight: 96, textAlignVertical: 'top' }}
        placeholder="Tell neighbours what you're happy to swap."
      />
      <Input
        label="Skills & interests (comma separated)"
        value={skills}
        onChangeText={setSkills}
        error={fieldError.skills}
        placeholder="Calculus tutoring, Meal prep, Plants"
      />
      </View>
      {error && (
        <Text
          accessibilityRole="alert"
          style={[theme.typography.body, styles.error]}
        >
          {error}
        </Text>
      )}
      <Button
        label={setupPrompt ? 'Save and continue' : exists ? 'Save changes' : 'Create profile'}
        onPress={save}
        loading={saving}
      />
      {setupPrompt ? (
        <Button
          label="Skip for now"
          variant="secondary"
          onPress={async () => {
            if (!finishProfilePrompt) {
              setError('Could not skip profile setup. Restart the application and try again.');
              return;
            }
            setSaving(true);
            setError(undefined);
            try {
              await finishProfilePrompt('skipped');
              router.back();
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Could not skip for now. Try again.');
              setSaving(false);
            }
          }}
          loading={saving}
        />
      ) : (
        <Button
          label="Cancel"
          variant="secondary"
          onPress={() => router.back()}
          disabled={saving}
        />
      )}
    </>;

  return (
    <>
      <Stack.Screen options={stackOptions} />
      {setupPrompt
        ? <ProfilePromptShell>{content}</ProfilePromptShell>
        : <Screen>{content}</Screen>}
    </>
  );
}

const styles = StyleSheet.create({
  promptOverlay: { flex: 1, justifyContent: 'center', backgroundColor: 'transparent' },
  promptScrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(23, 10, 28, 0.18)' },
  promptKeyboard: { flex: 1, justifyContent: 'center' },
  promptViewport: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: theme.spacing.lg },
  promptCard: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '100%',
    padding: theme.spacing.xxl,
    gap: theme.spacing.lg,
    borderRadius: theme.radius.lg + 4,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    shadowColor: theme.colors.text,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 28,
    elevation: 18,
  },
  promptHeader: { alignItems: 'center', gap: theme.spacing.sm },
  promptTitle: { ...theme.typography.heading, color: theme.colors.text, fontSize: 24, lineHeight: 30, textAlign: 'center' },
  promptDescription: { ...theme.typography.body, color: theme.colors.body, textAlign: 'center', maxWidth: 360 },
  promptFields: { gap: theme.spacing.md },
  error: { color: theme.colors.error },
});