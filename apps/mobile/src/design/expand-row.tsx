import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card } from './card';
import { RegisterRow, SectionTitle, type RowTone } from './register';
import type { Badge } from './status-badge';
import { colors, font, space } from './tokens';

export interface FactItem {
  label: string;
  value: string;
  sub?: string;
}

export interface ExpandRowProps {
  title: string;
  detail?: string;
  amount?: string;
  caption?: string;
  badge?: Badge;
  tone?: RowTone;
  strong?: boolean;
  facts?: FactItem[];
  note?: string;
  expanded: boolean;
  onToggle: () => void;
}

function FactLine({ label, value, sub }: FactItem) {
  return (
    <View style={styles.factWrap}>
      <View style={styles.factRow}>
        <Text numberOfLines={1} style={styles.factLabel}>{label}</Text>
        <Text numberOfLines={1} style={styles.factValue}>{value}</Text>
      </View>
      {sub ? <Text style={styles.factSub}>{sub}</Text> : null}
    </View>
  );
}

export function ExpandRow({ facts = [], note, expanded, onToggle, ...row }: ExpandRowProps) {
  const cleanNote = note?.trim() || '';
  const hasBody = facts.length > 0 || cleanNote.length > 0;

  if (!hasBody) {
    return <RegisterRow {...row} />;
  }

  return (
    <View>
      <RegisterRow
        {...row}
        trailing={<Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />}
        onPress={onToggle}
      />
      {expanded ? (
        <View style={styles.body}>
          {facts.map((fact, idx) => (
            <FactLine key={`${fact.label}-${idx}`} {...fact} />
          ))}
          {cleanNote ? <Text style={styles.note}>{cleanNote}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

export function DetailsCard({ title = 'Details', rows, notes }: { title?: string; rows: FactItem[]; notes?: string }) {
  const [noteOpen, setNoteOpen] = useState(false);
  const cleanNote = notes?.trim() || '';
  const longNote = cleanNote.length > 24 || cleanNote.includes('\n');

  if (rows.length === 0 && !cleanNote) {
    return null;
  }

  return (
    <Card>
      <SectionTitle title={title} />
      {rows.map((row) => (
        <RegisterRow key={row.label} title={row.label} caption={row.value} />
      ))}
      {cleanNote && !longNote ? <RegisterRow title="Notes" caption={cleanNote} /> : null}
      {cleanNote && longNote ? (
        <ExpandRow
          title="Notes"
          caption={noteOpen ? 'Hide' : 'View'}
          note={cleanNote}
          expanded={noteOpen}
          onToggle={() => setNoteOpen((v) => !v)}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  body: {
    backgroundColor: colors.canvas,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    gap: space.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  factWrap: { gap: 2 },
  factRow: { minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  factLabel: { ...font.small, color: colors.muted, flexShrink: 1 },
  factValue: { ...font.small, color: colors.text, fontVariant: ['tabular-nums'], textAlign: 'right', flexShrink: 0, maxWidth: '65%' },
  factSub: { ...font.small, color: colors.subtle, fontVariant: ['tabular-nums'] },
  note: { ...font.small, color: colors.subtle, paddingVertical: 2 },
});
