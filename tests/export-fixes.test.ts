import { describe, expect, it } from 'vitest';
import { evaluateVoiceoverReadiness } from '../server/render.ts';
import { getVillageRig, serializeRigSvg } from '../src/characters/index.ts';
import { resolveCanonicalCastMarks } from '../src/engine/renderer.ts';
import { detectRequestedAspectRatio } from '../src/shared/presets.ts';
import {
  balanceWordsAcrossTwoLines,
  splitWordsIntoBalancedChunks,
} from '../src/shared/subtitles.ts';
import type { Scene } from '../src/shared/types.ts';

function makeScene(overrides: Partial<Scene> = {}): Scene {
  return {
    id: overrides.id || 's1',
    narration: overrides.narration || 'கதிர்! நம்ம டீக்கடைக்கு ஃப்ரீ வைஃபை போட்டாச்சு!',
    headlineOverlay: overrides.headlineOverlay || 'Free Wi-Fi',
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

describe('export bug fixes', () => {
  it('blocks silent exports when 0/N scenes have voiceover unless allowSilent is true', () => {
    const unvoiced = [makeScene({ id: 's1' }), makeScene({ id: 's2' })];
    const blocked = evaluateVoiceoverReadiness(unvoiced, false);
    expect(blocked.ok).toBe(false);
    expect(blocked.voicedCount).toBe(0);
    expect(blocked.totalScenes).toBe(2);
    expect(blocked.error).toContain('0/2');

    const allowedSilent = evaluateVoiceoverReadiness(unvoiced, true);
    expect(allowedSilent.ok).toBe(true);

    const voiced = [
      makeScene({ id: 's1', audioFilename: 'tts_1.mp3', audioUrl: '/api/tts/audio/tts_1.mp3' }),
      makeScene({ id: 's2' }),
    ];
    const okWithVoice = evaluateVoiceoverReadiness(voiced, false);
    expect(okWithVoice.ok).toBe(true);
    expect(okWithVoice.voicedCount).toBe(1);
  });

  it('suppresses blocking static props on baker and messenger during action poses while keeping defaults', () => {
    const baker = getVillageRig('baker')!;
    const messenger = getVillageRig('messenger')!;

    // Default showcase mode ('action') keeps signature props
    const bakerDefault = serializeRigSvg(baker, { timeSec: 0.4, mode: 'action' });
    expect(bakerDefault).toContain('#cfa05c'); // baguettes

    const messengerDefault = serializeRigSvg(messenger, { timeSec: 0.4, mode: 'action' });
    expect(messengerDefault).toContain('id="bicycle"');
    expect(messengerDefault).toContain('#f4e8c9'); // envelope

    // Action poses must override static bread basket / bicycle / envelope while preserving scarf
    for (const mode of ['slap', 'hit_recoil', 'kuthu_dance', 'cry'] as const) {
      const bakerAction = serializeRigSvg(baker, { timeSec: 0.6, mode });
      expect(bakerAction, `baker ${mode} hides baguettes`).not.toContain('#cfa05c');
      expect(bakerAction).not.toContain('NaN');

      const messengerAction = serializeRigSvg(messenger, { timeSec: 0.6, mode });
      expect(messengerAction, `messenger ${mode} hides bicycle`).not.toContain('id="bicycle"');
      expect(messengerAction, `messenger ${mode} hides envelope`).not.toContain('#f4e8c9');
      expect(messengerAction, `messenger ${mode} keeps scarf`).toContain('id="scarf"');
      expect(messengerAction).not.toContain('NaN');
    }
  });

  it('keeps speaker/listener left-vs-right marks locked across cuts', () => {
    const scenes: Scene[] = [
      makeScene({ id: 's1', castIds: ['baker', 'messenger'], speakerId: 'baker' }),
      makeScene({ id: 's2', castIds: ['messenger', 'baker'], speakerId: 'messenger' }),
    ];

    const s1Marks = resolveCanonicalCastMarks(undefined, scenes, scenes[0].castIds!);
    const s2Marks = resolveCanonicalCastMarks(undefined, scenes, scenes[1].castIds!);
    expect(s1Marks).toEqual(['baker', 'messenger']);
    expect(s2Marks).toEqual(['baker', 'messenger']);

    const explicitMarks = resolveCanonicalCastMarks(['messenger', 'baker'], scenes, scenes[0].castIds!);
    expect(explicitMarks).toEqual(['messenger', 'baker']);
  });

  it('detects 9:16 / Vertical Short and 16:9 / landscape intent from prompts', () => {
    expect(detectRequestedAspectRatio('Create a 9:16 Vertical Short comedy about tea shop wifi')).toBe('9:16');
    expect(detectRequestedAspectRatio('YouTube Shorts skit: Senthil vs Kathir')).toBe('9:16');
    expect(detectRequestedAspectRatio('Make a portrait video in Tamil')).toBe('9:16');
    expect(detectRequestedAspectRatio('16:9 landscape explainer about coffee')).toBe('16:9');
    expect(detectRequestedAspectRatio('Two friends argue over a tea bill')).toBeNull();
  });

  it('splits Tamil captions evenly without tiny trailing orphan fragments', () => {
    const tamilWords = [
      'கதிர்!',
      'நம்ம',
      'டீக்கடைக்கு',
      'ஃப்ரீ',
      'வைஃபை',
      'போட்டாச்சு…',
    ];
    const chunks = splitWordsIntoBalancedChunks(tamilWords, 5);
    expect(chunks.map((c) => c.length)).toEqual([3, 3]);

    const measured = [
      { word: 'பாஸ்வேர்ட்', width: 140 },
      { word: 'என்னன்னா…', width: 150 },
      { word: 'முதல்ல', width: 110 },
      { word: 'டீ', width: 45 },
      { word: 'வாங்கு!', width: 115 },
    ];
    const lines = balanceWordsAcrossTwoLines(measured, 14, 340);
    expect(lines.length).toBe(2);
    expect(lines[0].length).toBe(2); // 140+14+150 = 304
    expect(lines[1].length).toBe(3); // 110+14+45+14+115 = 298 (almost identical!)
  });
});
