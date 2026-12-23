import { describe, expect, it } from 'vitest';
import {
  isMetadataOnlyLine,
  sanitizeHeadlineText,
  sanitizeSpokenAndCaptionText,
} from '../src/shared/subtitles.ts';
import { selectPeakEmotionScene } from '../src/engine/renderer.ts';
import type { Scene } from '../src/shared/types.ts';

function makeScene(overrides: Partial<Scene> & { id: string }): Scene {
  return {
    durationSec: 4,
    narration: 'Sample line',
    headlineOverlay: '',
    pose: 'explaining',
    expression: 'neutral',
    prop: 'none',
    camera: 'static',
    sfxCue: 'none',
    wordTimings: [],
    ...overrides,
  };
}

describe('strict narration, caption, and headline sanitizer', () => {
  it('detects pure metadata header lines and timestamp-only lines', () => {
    expect(isMetadataOnlyLine('Title: Free Wi-Fi Password')).toBe(true);
    expect(isMetadataOnlyLine('Topic: Kongu Tamil Tea Stall')).toBe(true);
    expect(isMetadataOnlyLine('Language: Tamil')).toBe(true);
    expect(isMetadataOnlyLine('Style: Anime Village')).toBe(true);
    expect(isMetadataOnlyLine('Characters: Senthil, Kathir')).toBe(true);
    expect(isMetadataOnlyLine('Beat 1:')).toBe(true);
    expect(isMetadataOnlyLine('Scene 2 -')).toBe(true);
    expect(isMetadataOnlyLine('ACT 1:')).toBe(true);
    expect(isMetadataOnlyLine('[00:00–00:05]')).toBe(true);
    expect(isMetadataOnlyLine('0:05')).toBe(true);
    expect(isMetadataOnlyLine('*laughs loudly*')).toBe(true);
    expect(isMetadataOnlyLine('அண்ணே, டீ சூப்பரா இருக்கு!')).toBe(false);
  });

  it('strips metadata, timestamps, stage cues, speaker prefixes, markdown, and *asterisks* while preserving Tamil Unicode', () => {
    const raw = [
      'Title: Free Wi-Fi Password',
      'Topic: Tea Stall Twist',
      'Language: Kongu Tamil',
      'Style: Comic',
      'Characters: Senthil, Kathir',
      'Beat 1:',
      '[00:00–00:05] **Senthil:** அண்ணே, Wi-Fi பாஸ்வேர்டு என்னங்க? *laughs loudly* Cam: close-up | Prop: tea glass | SFX: slap | VFX: impact_star | flipX: true',
      'Scene 2: (0–6s) `செந்தில்:` டீ குடிச்சிட்டு போங்க! ### Extra',
      'ACT 2: 0:05 **Kathir:** *sighs* முதல்ல `பில்` கொடுங்க!',
    ].join('\n');

    const cleaned = sanitizeSpokenAndCaptionText(raw);
    expect(cleaned).not.toMatch(/Title:|Topic:|Language:|Style:|Characters:/i);
    expect(cleaned).not.toMatch(/Beat 1|Scene 2|ACT 2/i);
    expect(cleaned).not.toMatch(/00:00|00:05|0:05|0–6s/);
    expect(cleaned).not.toMatch(/Cam:|Prop:|SFX:|VFX:|flipX:/i);
    expect(cleaned).not.toMatch(/Senthil:|Kathir:|செந்தில்:/i);
    expect(cleaned).not.toMatch(/laughs loudly|sighs/i);
    expect(cleaned).not.toMatch(/[*`#]/);
    expect(cleaned).toContain('அண்ணே, Wi-Fi பாஸ்வேர்டு என்னங்க?');
    expect(cleaned).toContain('டீ குடிச்சிட்டு போங்க!');
    expect(cleaned).toContain('முதல்ல பில் கொடுங்க!');
  });

  it('preserves bold emphasized words while removing stage directions in single asterisks', () => {
    const cleaned = sanitizeSpokenAndCaptionText('இது **சூப்பர்** ஐடியா *waves hand* மச்சான்!');
    expect(cleaned).toContain('சூப்பர்');
    expect(cleaned).not.toContain('waves hand');
    expect(cleaned).not.toContain('*');
  });

  it('sanitizes headlines cleanly without metadata or timestamps', () => {
    const headline = sanitizeHeadlineText('Scene 3: [00:10–00:15] **"FREE WI-FI?"** SFX: boom', 36);
    expect(headline).toBe('FREE WI-FI?');
  });
});

describe('trending thumbnail peak-emotion scene selection', () => {
  it('picks slap / impact / shocked / kuthu_dance over calm explaining scenes', () => {
    const calm = makeScene({ id: 's1', pose: 'explaining', expression: 'neutral' });
    const happy = makeScene({ id: 's2', pose: 'wave', expression: 'happy' });
    const peak = makeScene({
      id: 's3',
      pose: 'slap',
      expression: 'surprised',
      vfx: ['impact_star'],
      narration: 'என்னா அடிடா சாமி!',
    });
    const out = makeScene({ id: 's4', pose: 'pointing', expression: 'confused' });

    expect(selectPeakEmotionScene([calm, happy, peak, out])?.id).toBe('s3');
  });

  it('ranks kuthu_dance and celebrating above neutral idle scenes', () => {
    const idle = makeScene({ id: 'a1', pose: 'idle', expression: 'neutral' });
    const dance = makeScene({ id: 'a2', pose: 'kuthu_dance', expression: 'happy' });
    expect(selectPeakEmotionScene([idle, dance])?.id).toBe('a2');
  });
});
