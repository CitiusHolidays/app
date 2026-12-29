import { type FeedbackCategory, FEEDBACK_COMMENT_MAX_LENGTH } from '@citius/backend/customer';
import { face, Text, useAppTheme } from '@citius/ui';
import { type ComponentRef, useRef, useState } from 'react';
import { StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';

import { useI18n } from '@/i18n/i18n';

import { fieldHeight, PAD } from './field-height';

/** One question and the box for its answer. `onFocus` hands over the box, to keep it in sight, and `onBlur` says it is left. */
export function AnswerField({
  category,
  label,
  locked,
  onBlur,
  onChange,
  onFocus,
  prompt,
  ref,
  room,
  value,
}: {
  category: FeedbackCategory;
  label: string;
  locked: boolean;
  onBlur: (box: ComponentRef<typeof View> | null) => void;
  onChange: (category: FeedbackCategory, text: string) => void;
  onFocus: (box: ComponentRef<typeof View> | null) => void;
  prompt: string;
  ref?: React.Ref<ComponentRef<typeof TextInput>>;
  /** The height between the bar and what covers the page's end; null while no field is typed in. */
  room: number | null;
  value: string;
}) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const [focused, setFocused] = useState(false);
  const box = useRef<ComponentRef<typeof View>>(null);
  const { fontSize, lineHeight } = theme.type.body;
  const { fontScale } = useWindowDimensions();
  const { least, most } = fieldHeight({ empty: !value, fontScale, lineHeight, room: focused ? room : null });
  // The outline doubles inward while the field has the focus, so the words do not move.
  const edge = focused ? 2 : 1;
  return (
    <View style={styles.field}>
      <Text accessibilityElementsHidden importantForAccessibility="no" variant="bodyStrong">
        {label}
      </Text>
      <View
        collapsable={false}
        ref={box}
        style={{ backgroundColor: theme.color.raised, borderColor: focused ? theme.color.link : theme.color.controlBorder, borderRadius: theme.radius.inner, borderWidth: edge }}
      >
        <TextInput
          accessibilityHint={prompt}
          accessibilityLabel={label}
          editable={!locked}
          keyboardAppearance={theme.scheme}
          maxLength={FEEDBACK_COMMENT_MAX_LENGTH}
          multiline
          onBlur={() => {
            setFocused(false);
            onBlur(box.current);
          }}
          onChangeText={(text) => onChange(category, text)}
          onFocus={() => {
            setFocused(true);
            onFocus(box.current);
          }}
          placeholder={prompt}
          placeholderTextColor={theme.color.quiet}
          ref={ref}
          style={[
            styles.input,
            face(theme, 'regular'),
            { color: theme.color.ink, fontSize, lineHeight, maxHeight: most && most - edge * 2, minHeight: least - edge * 2, paddingHorizontal: 16 - edge, paddingVertical: PAD - edge },
          ]}
          testID={`answer-${category}`}
          textAlignVertical="top"
          value={value}
        />
      </View>
      {value.length >= FEEDBACK_COMMENT_MAX_LENGTH ? (
        <Text accessibilityLiveRegion="polite" tone="quiet" variant="secondary">
          {t('feedback.longest', { count: FEEDBACK_COMMENT_MAX_LENGTH })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 7 },
  input: { flexGrow: 0 },
});
