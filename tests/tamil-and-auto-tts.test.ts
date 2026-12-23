import { describe, expect, it } from 'vitest';
import {
  buildSingleSceneSystemPrompt,
  buildSystemPrompt,
  buildTamilPreservationInstruction,
  generateStoryboard,
} from '../server/storyboard.ts';
import { buildJsonRepairPrompt } from '../src/lib/llm/schema.ts';
import {
  DEFAULT_TAMIL_VOICE,
  EDGE_TTS_VOICES,
  TAMIL_SCRIPT_RE,
  VOICE_LOCALE_FILTERS,
  detectTamilContent,
  shouldUseTamilVoice,
} from '../src/shared/presets.ts';
import type { Scene } from '../src/shared/types.ts';

function makeScene(overrides: Partial<Scene> = {}): Scene {
  return {
    id: overrides.id || 's1',
    narration: overrides.narration || 'Two friends share a morning coffee by the square.',
    headlineOverlay: overrides.headlineOverlay || 'Morning Coffee',
    durationSec: overrides.durationSec ?? 5,
    pose: overrides.pose || 'explaining',
    expression: overrides.expression || 'happy',
    prop: overrides.prop || 'none',
    camera: overrides.camera || 'static',
    sfxCue: overrides.sfxCue || 'none',
    wordTimings: overrides.wordTimings || [],
    ...overrides,
  };
}

describe('Tamil dialogue preservation and voice auto-selection', () => {
  it('detects Tamil Unicode script and Tamil / Kongu Tamil requests', () => {
    expect(detectTamilContent('கதிர்! நம்ம டீக்கடைக்கு ஃப்ரீ வைஃபை போட்டாச்சு!')).toBe(true);
    expect(detectTamilContent('Write a Kongu Tamil comedy short about Wi-Fi')).toBe(true);
    expect(detectTamilContent('Tamil script dialogue for two friends')).toBe(true);
    expect(detectTamilContent('Two friends argue over a tea bill in English')).toBe(false);
    expect(detectTamilContent('')).toBe(false);
  });

  it('determines when a project should auto-select Tamil TTS voiceover', () => {
    expect(
      shouldUseTamilVoice({
        topic: 'Free Wi-Fi comedy',
        rawScript: 'பாஸ்வேர்ட் என்னன்னா… முதல்ல டீ வாங்கு!',
        scenes: [],
      }),
    ).toBe(true);

    expect(
      shouldUseTamilVoice({
        topic: 'Kongu Tamil tea shop skit',
        rawScript: '',
        scenes: [makeScene()],
      }),
    ).toBe(true);

    expect(
      shouldUseTamilVoice({
        topic: 'Tea shop skit',
        rawScript: '',
        scenes: [makeScene({ narration: 'ஏய் மச்சி! சீக்கிரம் வா!' })],
      }),
    ).toBe(true);

    expect(
      shouldUseTamilVoice({
        topic: 'Bakery morning',
        rawScript: 'Fresh loaves are ready in the coastal square.',
        scenes: [makeScene()],
      }),
    ).toBe(false);
  });

  it('exposes Tamil locale filter and Tamil Neural voices in presets', () => {
    expect(VOICE_LOCALE_FILTERS.some((f) => f.id === 'ta' && f.label === 'Tamil')).toBe(true);
    expect(EDGE_TTS_VOICES.some((v) => v.id === DEFAULT_TAMIL_VOICE && v.locale === 'ta-IN')).toBe(true);
    expect(EDGE_TTS_VOICES.some((v) => v.id === 'ta-IN-PallaviNeural' && v.locale === 'ta-IN')).toBe(true);
  });

  it('injects strict Tamil script preservation rules into storyboard and repair prompts', () => {
    expect(buildTamilPreservationInstruction(false)).toBe('');
    const rule = buildTamilPreservationInstruction(true);
    expect(rule).toContain('U+0B80–U+0BFF');
    expect(rule).toContain('NEVER translate Tamil dialogue into English');
    expect(rule).toContain('Tanglish');

    const sysPromptTamil = buildSystemPrompt('9:16', 30, [], undefined, true);
    expect(sysPromptTamil).toContain('CRITICAL LANGUAGE RULE');
    expect(sysPromptTamil).toContain('STRICTLY in Tamil Unicode script');
    const sysPromptEn = buildSystemPrompt('9:16', 30, [], undefined, false);
    expect(sysPromptEn).not.toContain('CRITICAL LANGUAGE RULE');

    const singleTamil = buildSingleSceneSystemPrompt('9:16', [], true);
    expect(singleTamil).toContain('CRITICAL LANGUAGE RULE');
    const singleEn = buildSingleSceneSystemPrompt('9:16', [], false);
    expect(singleEn).not.toContain('CRITICAL LANGUAGE RULE');

    const repairTamil = buildJsonRepairPrompt('{bad', 'invalid json', true);
    expect(repairTamil).toContain('Tamil');
    expect(repairTamil).toContain('U+0B80–U+0BFF');
    const repairEn = buildJsonRepairPrompt('{bad', 'invalid json', false);
    expect(repairEn).not.toContain('U+0B80–U+0BFF');
  });

  it('preserves Tamil lines verbatim and recommends Valluvar voice in offline storyboard generation', async () => {
    const tamilScript = [
      'கதிர்! நம்ம டீக்கடைக்கு ஃப்ரீ வைஃபை போட்டாச்சு!',
      'அப்போ பாஸ்வேர்ட் சொல்லுடா மச்சி!',
      'பாஸ்வேர்ட் என்னன்னா… முதல்ல டீ வாங்கு!',
    ].join('\n');

    const result = await generateStoryboard({
      topic: 'Free Wi-Fi Password',
      script: tamilScript,
      aspectRatio: '16:9',
      targetDurationSec: 30,
      routerSettings: { mode: 'offline' },
    });

    expect(result.detectedLanguage).toBe('ta');
    expect(result.recommendedVoice).toBe(DEFAULT_TAMIL_VOICE);
    expect(result.scenes.length).toBeGreaterThanOrEqual(3);
    for (const scene of result.scenes) {
      expect(TAMIL_SCRIPT_RE.test(scene.narration)).toBe(true);
    }
    const combinedNarration = result.scenes.map((s) => s.narration).join(' ');
    expect(combinedNarration).toContain('ஃப்ரீ வைஃபை');
    expect(combinedNarration).toContain('முதல்ல டீ வாங்கு');

    const enResult = await generateStoryboard({
      topic: 'Morning Bakery',
      script: 'The baker opens the shutter before sunrise. Warm bread fills the alley.',
      aspectRatio: '16:9',
      targetDurationSec: 30,
      routerSettings: { mode: 'offline' },
    });
    expect(enResult.detectedLanguage).toBe('en');
    expect(enResult.recommendedVoice).toBeUndefined();
  });

  it('uses stronger exponential backoff for HTTP 429 rate limits than other transient TTS errors', async () => {
    const { getEdgeTtsRetryDelayMs } = await import('../server/tts.ts');
    expect(getEdgeTtsRetryDelayMs(1, true, 0)).toBe(2000);
    expect(getEdgeTtsRetryDelayMs(2, true, 0)).toBe(4000);
    expect(getEdgeTtsRetryDelayMs(3, true, 0)).toBe(8000);
    expect(getEdgeTtsRetryDelayMs(4, true, 0)).toBe(12000);
    expect(getEdgeTtsRetryDelayMs(1, false, 0)).toBe(800);
    expect(getEdgeTtsRetryDelayMs(2, false, 0)).toBe(1600);
    expect(getEdgeTtsRetryDelayMs(4, false, 0)).toBe(6000);
  });
});
