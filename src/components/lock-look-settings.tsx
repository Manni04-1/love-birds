import { useState } from 'react';
import { View } from 'react-native';

import { useAppLock } from '@/components/app-lock';
import { GlassSwitch } from '@/components/glass-switch';
import { LockNoteSheet } from '@/components/lock-note';
import { Button, Chip, Field, Glyph, Row, T } from '@/components/ui';
import type { Tone } from '@/content/lock-lines';
import { deviceWord } from '@/lib/device';
import { saveLook, useLockLook, type LockLook } from '@/lib/lock-look';
import { space, useColors } from '@/lib/theme';

const TONES: { tone: Tone; label: string; blurb: string }[] = [
  { tone: 'cute', label: 'Cute', blurb: 'Sweet and silly.' },
  { tone: 'romantic', label: 'Romantic', blurb: 'Soft and loving.' },
  { tone: 'cheeky', label: 'Cheeky', blurb: 'Teasing, with the odd demand for kisses.' },
  { tone: 'minimal', label: 'Minimal', blurb: 'A plain greeting, no chatter, and it opens straight away.' },
];
const GREETERS: { greeter: LockLook['greeter']; label: string }[] = [
  { greeter: 'both', label: 'Both, in turns' },
  { greeter: 'panda', label: 'Panda' },
  { greeter: 'kangaroo', label: 'Kangaroo' },
];

function Choice({ title, note, value, onChange }: { title: string; note: string; value: boolean; onChange: (on: boolean) => void }) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <View style={{ flex: 1 }}>
        <T variant="strong">{title}</T>
        <T variant="small" muted>
          {note}
        </T>
      </View>
      <GlassSwitch value={value} onValueChange={onChange} accessibilityLabel={title} />
    </Row>
  );
}

/** How the lock screen greets you, and the way to see it. Saved as you go, on this phone only. */
export function LockLookSettings({ name, partnerName }: { name: string; partnerName: string }) {
  const c = useColors();
  const look = useLockLook();
  const { lockNow } = useAppLock();
  const [writing, setWriting] = useState(false);
  return (
    <>
      <T variant="small" muted>
        Panda and Kangaroo meet you at the door. This is just for you, on this {deviceWord}.
      </T>
      <Field label="What they call you" value={look.callMe} onChangeText={(callMe) => saveLook({ callMe })} placeholder={name} maxLength={24} />
      <Field label="Your own welcome (optional)" value={look.welcome} onChangeText={(welcome) => saveLook({ welcome })} placeholder="Leave empty for a new greeting each time" maxLength={60} />
      <T variant="small" muted style={{ fontWeight: '700' }}>
        How they talk
      </T>
      <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
        {TONES.map((t) => (
          <Chip key={t.tone} label={t.label} selected={look.tone === t.tone} onPress={() => saveLook({ tone: t.tone })} />
        ))}
      </Row>
      <T variant="small" muted>
        {TONES.find((t) => t.tone === look.tone)?.blurb}
      </T>
      {look.tone !== 'minimal' && (
        <>
          <T variant="small" muted style={{ fontWeight: '700' }}>
            Who greets you
          </T>
          <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
            {GREETERS.map((g) => (
              <Chip key={g.greeter} label={g.label} selected={look.greeter === g.greeter} onPress={() => saveLook({ greeter: g.greeter })} />
            ))}
          </Row>
          {look.greeter === 'both' && (
            <Choice title="Little opening scenes" note="They play a tiny scene when the lock screen opens. You never have to wait for it. Off, one of them just says hello." value={look.scenes} onChange={(scenes) => saveLook({ scenes })} />
          )}
          <Choice title="A soft sparkle when it opens" note="A quiet sound when your PIN is right." value={look.sound} onChange={(sound) => saveLook({ sound })} />
        </>
      )}
      <Choice
        title="Show notes before unlocking"
        note={`When ${partnerName} leaves you a note, anyone holding this ${deviceWord} can read it. Off keeps it hidden until you unlock.`}
        value={look.noteFirst}
        onChange={(noteFirst) => saveLook({ noteFirst })}
      />
      <Button title={`Leave a note for ${partnerName}`} variant="outline" icon={<Glyph name="mail" color={c.ink} size={18} />} onPress={() => setWriting(true)} />
      <Button title="See your lock screen" variant="ghost" onPress={lockNow} />
      <LockNoteSheet open={writing} onClose={() => setWriting(false)} partnerName={partnerName} />
    </>
  );
}
