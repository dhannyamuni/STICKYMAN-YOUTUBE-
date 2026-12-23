import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { compileSkitTimeline } from '../server/director.ts';
import { buildSystemPrompt, buildTamilPreservationInstruction } from '../server/storyboard.ts';
import {
  resolvePairedListenerAction,
  resolveVariedSpeakerAction,
} from '../src/engine/renderer.ts';
import { getVillageGroundYRatio, VILLAGE_SETTINGS } from '../src/shared/village.ts';
import type { SkitDocument } from '../src/shared/skit.ts';

describe('4 final export polish fixes', () => {
  it('grounds every village setting onto its cobblestone/road plane safely above captions', () => {
    for (const s of VILLAGE_SETTINGS) {
      const y16 = getVillageGroundYRatio(s.id, '16:9');
      const y9 = getVillageGroundYRatio(s.id, '9:16');
      expect(y16, `${s.id} 16:9 grounded`).toBeGreaterThanOrEqual(0.78);
      expect(y16, `${s.id} 16:9 above caption`).toBeLessThanOrEqual(0.83);
      expect(y9, `${s.id} 9:16 grounded`).toBeGreaterThanOrEqual(0.77);
      expect(y9, `${s.id} 9:16 above caption`).toBeLessThanOrEqual(0.81);
    }
    expect(getVillageGroundYRatio('coastal_alley', '16:9')).toBe(0.79);
    expect(getVillageGroundYRatio('sunset_cliff', '9:16')).toBe(0.78);
  });

  it('keeps 16:9 for YouTube video/horizontal/landscape prompts and strips metadata headers', async () => {
    const { detectRequestedAspectRatio } = await import('../src/shared/presets.ts');
    const { parseScriptOffline } = await import('../src/lib/llm/offlineParser.ts');

    expect(detectRequestedAspectRatio('Create a 16:9 YouTube video about tea shop Wi-Fi')).toBe('16:9');
    expect(detectRequestedAspectRatio('Horizontal comedy sketch in Tamil')).toBe('16:9');
    expect(detectRequestedAspectRatio('A short 16:9 landscape comedy story')).toBe('16:9');
    expect(detectRequestedAspectRatio('Vertical Reels video in Kongu Tamil')).toBe('9:16');
    expect(detectRequestedAspectRatio('9:16 YouTube Shorts comedy')).toBe('9:16');
    expect(detectRequestedAspectRatio('YouTube video explaining coffee brewing')).toBe('16:9');

    const parsed = parseScriptOffline({
      topic: 'Free Wi-Fi Password',
      script: [
        'Title: Free Wi-Fi Password',
        'Language: Kongu Tamil',
        'Format: 16:9',
        'கதிர்! நம்ம டீக்கடைக்கு ஃப்ரீ வைஃபை போட்டாச்சு!',
        'பாஸ்வேர்ட் என்னன்னா முதல்ல டீ வாங்கு!',
      ].join('\n'),
      targetDurationSec: 30,
      activeCast: [],
    });
    const combined = parsed.scenes.map((s) => s.narration).join(' ');
    expect(combined).not.toContain('Title:');
    expect(combined).not.toContain('Language:');
    expect(combined).not.toContain('Format:');
    expect(combined).toContain('ஃப்ரீ வைஃபை');
  });

  it('normalizes MP4 audio to YouTube Shorts -14 LUFS loudness before alimiter', () => {
    const renderSrc = fs.readFileSync(path.join(process.cwd(), 'server/render.ts'), 'utf-8');
    const matches = renderSrc.match(
      /aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,loudnorm=I=-14:TP=-1\.5:LRA=11,alimiter=limit=0\.95,apad=/g,
    );
    expect(matches?.length).toBe(2);
  });

  it('pairs action/reaction poses and varies consecutive dialogue beats', () => {
    // hit_recoil / impact_star -> listener slap during impact window
    const slapPair = resolvePairedListenerAction({
      speakerPose: 'hit_recoil',
      speakerExpression: 'terrified',
      speakerVfx: ['impact_star'],
      localTime: 0.4,
      isComedyConflict: true,
    });
    expect(slapPair.pose).toBe('slap');
    expect(slapPair.vfx).toContain('impact_star');

    // knockout -> listener punch during impact window
    const punchPair = resolvePairedListenerAction({
      speakerPose: 'knockout',
      speakerExpression: 'dizzy',
      localTime: 0.5,
      isComedyConflict: true,
    });
    expect(punchPair.pose).toBe('punch');

    // After impact window, attacker settles into fight_stance / smirk
    const postImpact = resolvePairedListenerAction({
      speakerPose: 'hit_recoil',
      speakerExpression: 'terrified',
      localTime: 2.0,
      isComedyConflict: true,
    });
    expect(postImpact.pose).toBe('fight_stance');
    expect(postImpact.expression).toBe('smirk');

    // kuthu_dance in comedy conflict -> loser cries with tears
    const winLosePair = resolvePairedListenerAction({
      speakerPose: 'kuthu_dance',
      speakerExpression: 'happy',
      localTime: 0.5,
      isComedyConflict: true,
    });
    expect(winLosePair.pose).toBe('cry');
    expect(winLosePair.expression).toBe('crying');
    expect(winLosePair.vfx).toContain('tears');

    // Consecutive identical dialogue beats vary
    const b1 = resolveVariedSpeakerAction('explaining', 'neutral', undefined, 0);
    const b2 = resolveVariedSpeakerAction('explaining', 'neutral', b1.pose, 1);
    const b3 = resolveVariedSpeakerAction('explaining', 'neutral', b2.pose, 2);
    expect(b1.pose).toBe('explaining');
    expect(b2.pose !== b1.pose || b2.expression !== b1.expression).toBe(true);
    expect(b3.pose !== b2.pose || b3.expression !== b2.expression).toBe(true);

    // Director timeline wires paired reactions automatically
    const skit: SkitDocument = {
      schemaVersion: 1,
      meta: {
        id: 'pair-test',
        title: 'Wi-Fi Twist',
        template: 'exchange',
        language: 'ta-IN',
        dialect: 'kongu',
        tags: ['tamil', 'comedy'],
      },
      format: {
        aspectRatio: '9:16',
        fps: 30,
        maxDurationSec: 30,
        captionStyle: 'dark-pill',
        harfbuzzFont: 'Noto Sans Tamil',
      },
      stage: {
        background: 'coastal_alley.png',
        renderMode: 'village-cast',
      },
      cast: [
        {
          id: 'senthil',
          characterId: 'baker',
          label: 'Senthil',
          mark: 'left',
          flipX: false,
          voice: { provider: 'edge-tts', voiceId: 'ta-IN-ValluvarNeural', rate: '+0%', pitch: '+0Hz' },
        },
        {
          id: 'kathir',
          characterId: 'messenger',
          label: 'Kathir',
          mark: 'right',
          flipX: true,
          voice: { provider: 'edge-tts', voiceId: 'ta-IN-ValluvarNeural', rate: '+0%', pitch: '+0Hz' },
        },
      ],
      beats: [
        {
          id: 'b1',
          speaker: 'senthil',
          line: 'முதல்ல டீ வாங்கு!',
          pose: 'explaining',
          expression: 'happy',
        },
        {
          id: 'b2',
          speaker: 'kathir',
          line: 'அய்யோ என்ன அடிடா இது!',
          pose: 'hit_recoil',
          expression: 'terrified',
        },
        {
          id: 'b3',
          speaker: 'senthil',
          line: 'வைஃபை வேணும்னா டீ தான் பாஸ்வேர்ட்!',
          pose: 'kuthu_dance',
          expression: 'happy',
        },
      ],
    };
    const tl = compileSkitTimeline(skit);
    expect(tl.beats[1].reactions.senthil).toBe('slap');
    expect(tl.beats[2].reactions.kathir).toBe('cry');
  });

  it('locks Tamil captions and guides clean CTA phrasing in storyboard prompts', () => {
    const tamilRule = buildTamilPreservationInstruction(true);
    expect(tamilRule).toContain('headlineOverlay');
    expect(tamilRule).toContain('STRICTLY in Tamil Unicode script');

    const prompt = buildSystemPrompt('9:16', 30, [], undefined, true);
    expect(prompt).toContain('Comment below and subscribe!');
    expect(prompt).toContain('never awkward phrasing like "subscribe in the comments"');
  });
});
