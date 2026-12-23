import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  buildMouthEnvelopeFromPcm,
  buildSeoMetadata,
  findActiveWordAtMs,
  mapAmplitudeToMouthState,
  resolveCameraCut,
  resolveTextCueTimings,
  SAFE_AREA_9_16,
  type SkitDocument,
  validateSkitDocument,
} from '../src/shared/skit.ts';
import { compileSkitTimeline } from '../server/director.ts';
import { computeVoiceCacheKey } from '../server/tts.ts';

const CHARACTER_IDS = new Set([
  'messenger',
  'baker',
  'captain',
  'florist',
  'artist',
  'accordionist',
  'gelato-seller',
  'village-elder',
  'fisherman',
  'school-kid',
]);

function loadTemplate(name: string): SkitDocument {
  const filePath = path.resolve(process.cwd(), 'templates', `${name}.json`);
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as SkitDocument;
}

describe('skit.json validation & starter templates', () => {
  it('validates all 5 Kongu Tamil starter templates cleanly', () => {
    for (const tpl of ['exchange', 'interview', 'me-vs-me', 'pov-monologue', 'text-slam']) {
      const doc = loadTemplate(tpl);
      const report = validateSkitDocument(doc, CHARACTER_IDS);
      expect(report.errors, `${tpl} errors`).toEqual([]);
      expect(report.ok, `${tpl} should pass`).toBe(true);
    }
  });

  it('rejects unknown characterId, speaker, and camera focus', () => {
    const doc = loadTemplate('exchange');
    doc.cast[0].characterId = 'nonexistent-hero';
    doc.beats[0].speaker = 'ghost';
    doc.beats[0].camera = { shot: 'medium', focus: 'unknown-actor' };

    const report = validateSkitDocument(doc, CHARACTER_IDS);
    expect(report.ok).toBe(false);
    const codes = report.errors.map((e) => e.code);
    expect(codes).toContain('CHARACTER_NOT_FOUND');
    expect(codes).toContain('SPEAKER_NOT_IN_CAST');
    expect(codes).toContain('CAMERA_FOCUS_NOT_IN_CAST');
  });

  it('flags 9:16 YouTube Shorts safe-area violations', () => {
    const doc = loadTemplate('exchange');
    doc.stage.overlay = {
      positionY: SAFE_AREA_9_16.topMinY - 50,
      captionY: SAFE_AREA_9_16.bottomMaxY + 80,
      rightEdgeX: SAFE_AREA_9_16.rightMaxX + 40,
    };
    doc.beats[0].text = [
      { kind: 'slam', value: 'TOO HIGH', y: 120, x: 980 },
    ];

    const report = validateSkitDocument(doc, CHARACTER_IDS);
    expect(report.ok).toBe(false);
    const codes = report.errors.map((e) => e.code);
    expect(codes).toContain('SAFE_AREA_TOP');
    expect(codes).toContain('SAFE_AREA_BOTTOM');
    expect(codes).toContain('SAFE_AREA_RIGHT');
  });

  it('warns when Tamil caption exceeds 2 lines and fails duration overflow', () => {
    const doc = loadTemplate('pov-monologue');
    doc.format.maxDurationSec = 5;
    doc.beats[0].captionText =
      'இந்த வசனம் மிகவும் நீளமாக இருப்பதால் ஹார்ஃப்பஸ் தமிழில் இரண்டு வரிகளுக்கு மேல் நிச்சயம் மடங்கும் என்று எதிர்பார்க்கப்படுகிறது';

    const report = validateSkitDocument(doc, CHARACTER_IDS);
    expect(report.warnings.some((w) => w.code === 'CAPTION_TOO_LONG')).toBe(true);
    expect(report.errors.some((e) => e.code === 'DURATION_EXCEEDED')).toBe(true);
  });
});

describe('computeVoiceCacheKey determinism', () => {
  it('returns identical SHA-256 hex for identical inputs and changes on actingNote/line changes', () => {
    const base = {
      provider: 'edge-tts' as const,
      voiceId: 'ta-IN-ValluvarNeural',
      rate: '+8%',
      pitch: '+2Hz',
      actingNote: 'Deadpan Kongu sarcasm',
      line: 'ஏண்ணே, டீ போடுங்க!',
    };
    const k1 = computeVoiceCacheKey(base);
    const k2 = computeVoiceCacheKey({ ...base, line: '  ஏண்ணே, டீ போடுங்க!  ' });
    const k3 = computeVoiceCacheKey({ ...base, actingNote: 'Excited shout' });
    expect(k1).toMatch(/^[a-f0-9]{64}$/);
    expect(k1).toBe(k2);
    expect(k1).not.toBe(k3);
  });
});

describe('mouthEnvelope mapping from PCM', () => {
  it('maps amplitude thresholds deterministically to all 4 SVG mouth states', () => {
    expect(mapAmplitudeToMouthState(0)).toBe('closed');
    expect(mapAmplitudeToMouthState(0.05)).toBe('closed');
    expect(mapAmplitudeToMouthState(0.1)).toBe('smile');
    expect(mapAmplitudeToMouthState(0.3)).toBe('talk_o');
    expect(mapAmplitudeToMouthState(0.8)).toBe('talk_wide');
  });

  it('produces closed and active states across silence and loud sine windows', () => {
    const sampleRate = 24000;
    const pcm = new Int16Array(sampleRate / 5); // 200ms (5 windows of 40ms)
    // First 80ms silence, remaining 120ms loud speech-like wave
    for (let i = Math.floor(sampleRate * 0.08); i < pcm.length; i++) {
      pcm[i] = Math.round(Math.sin(i * 0.12) * 20000);
    }
    const env = buildMouthEnvelopeFromPcm(pcm, sampleRate, 40);
    expect(env.length).toBe(5);
    expect(env[0].state).toBe('closed');
    expect(env[1].state).toBe('closed');
    expect(env[3].state).toBe('talk_wide');
    expect(env[4].tMs).toBe(160);
  });
});

describe('word-timing lookup for text slams', () => {
  it('matches active word and anchors slam cue timestamp to spoken word start', () => {
    const words = [
      { word: 'நம்ம', startMs: 100, endMs: 420 },
      { word: 'ஊருல', startMs: 440, endMs: 780 },
      { word: 'AI', startMs: 800, endMs: 1050 },
      { word: 'டீ!', startMs: 1070, endMs: 1400 },
    ];
    expect(findActiveWordAtMs(words, 850)?.word).toBe('AI');
    expect(findActiveWordAtMs(words, 2000)).toBeNull();

    const doc = loadTemplate('exchange');
    const cues = resolveTextCueTimings(doc.beats[0], 0, 120, 1600, words);
    expect(cues[0].startMs).toBe(920); // 120ms audioStartMs + 800ms "AI" word start
    expect(cues[0].endMs).toBe(1820);
  });
});

describe('camera director cuts & SEO metadata', () => {
  it('selects deterministic shots and alternates angle across beats', () => {
    const doc = loadTemplate('exchange');
    const first = resolveCameraCut({ ...doc.beats[0], camera: undefined }, null, 0, doc.cast);
    const second = resolveCameraCut({ ...doc.beats[1], camera: undefined }, first.shot, 1, doc.cast);
    const punch = resolveCameraCut(
      { ...doc.beats[2], camera: undefined, expression: 'surprised' },
      second.shot,
      2,
      doc.cast,
    );
    expect(first.shot).toBe('wide');
    expect(second.shot).toBe('two_shot');
    expect(punch.shot).toBe('punch_in');
    expect(punch.shake).toBe(true);
  });

  it('compiles timeline with listener reactions and caps YouTube SEO tags to 500 chars', () => {
    const doc = loadTemplate('exchange');
    doc.meta.tags = Array.from({ length: 20 }, (_, i) => `kongutamilcomedytagnumber${i}`);
    const timeline = compileSkitTimeline(doc, null);
    expect(timeline.beats.length).toBe(doc.beats.length);
    expect(timeline.beats[0].reactions.murugan).toBeDefined();

    const seo = buildSeoMetadata(doc, timeline);
    expect(seo.totalTagChars).toBeLessThanOrEqual(500);
    expect(seo.chapters.length).toBe(doc.beats.length);
  });
});
