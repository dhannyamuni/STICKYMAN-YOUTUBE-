import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { BASE_POSES, getAnimatedSkeleton, type Skeleton } from '../src/engine/poses.ts';
import {
  mapSceneExpressionToRigExpression,
  mapScenePoseToRigPose,
} from '../src/engine/renderer.ts';
import { computeImpactShake, resolveAutoVfx } from '../src/engine/vfx.ts';
import {
  VALID_EXPRESSIONS,
  VALID_POSES,
  VALID_VFX,
  validateSkitDocument,
  type SkitDocument,
} from '../src/shared/skit.ts';
import { compileSkitTimeline } from '../server/director.ts';
import { getVillageRig, serializeRigSvg } from '../src/characters/index.ts';

const REQUIRED_NEW_POSES = [
  'dance',
  'kuthu_dance',
  'celebrating',
  'laugh',
  'facepalm',
  'shrug',
  'applause',
  'fight_stance',
  'punch',
  'kick',
  'slap',
  'dodge',
  'hit_recoil',
  'fall_down',
  'knockout',
  'jump',
  'sneak',
  'sleep',
  'bow',
  'cry',
  'wave',
  'call_phone',
  'sip_tea',
  'type_work',
] as const;

const REQUIRED_NEW_EXPRESSIONS = [
  'angry',
  'sad',
  'laughing',
  'crying',
  'terrified',
  'smirk',
  'confused',
  'blush',
  'sleepy',
  'proud',
  'evil',
  'dizzy',
] as const;

const REQUIRED_VFX = [
  'anger_vein',
  'sweat_drop',
  'tears',
  'hearts',
  'spark',
  'impact_star',
  'speed_lines',
  'dust_puff',
  'music_notes',
  'zzz',
  'question_marks',
  'stars_orbit',
] as const;

function expectFiniteSkeleton(s: Skeleton, label: string): void {
  const vecKeys: Array<Exclude<keyof Skeleton, 'headTilt'>> = [
    'hip',
    'shoulder',
    'head',
    'elbowL',
    'handL',
    'elbowR',
    'handR',
    'kneeL',
    'footL',
    'kneeR',
    'footR',
  ];
  for (const k of vecKeys) {
    expect(Number.isFinite(s[k].x), `${label}.${k}.x finite`).toBe(true);
    expect(Number.isFinite(s[k].y), `${label}.${k}.y finite`).toBe(true);
  }
  expect(Number.isFinite(s.headTilt), `${label}.headTilt finite`).toBe(true);
}

describe('action poses, emotions & comic VFX pack', () => {
  it('defines every required pose in BASE_POSES with finite joint coordinates across t=0..5s', () => {
    for (const pose of REQUIRED_NEW_POSES) {
      expect(BASE_POSES[pose], `BASE_POSES.${pose}`).toBeDefined();
      expectFiniteSkeleton(BASE_POSES[pose], `base:${pose}`);
      for (const t of [0, 0.12, 0.25, 0.5, 1.0, 2.3, 3.7, 5.0]) {
        const skel = getAnimatedSkeleton('idle', pose, t, t % 1 < 0.5);
        expectFiniteSkeleton(skel, `${pose}@${t}`);
      }
    }
  });

  it('maps every StickmanPose distinctly in mapScenePoseToRigPose without collapsing to generic action', () => {
    const mapped = new Set<string>();
    for (const pose of VALID_POSES) {
      const rigMode = mapScenePoseToRigPose(pose);
      expect(rigMode, `mapScenePoseToRigPose(${pose})`).not.toBe('action');
      expect(mapped.has(rigMode), `duplicate rig mode "${rigMode}" for pose "${pose}"`).toBe(false);
      mapped.add(rigMode);
    }
    expect(mapped.size).toBe(VALID_POSES.size);
  });

  it('maps every StickmanExpression distinctly in mapSceneExpressionToRigExpression and renders valid SVG', () => {
    const rig = getVillageRig('messenger');
    expect(rig).toBeDefined();
    for (const expr of VALID_EXPRESSIONS) {
      expect(mapSceneExpressionToRigExpression(expr)).toBe(expr);
      const xml = serializeRigSvg(rig!, {
        timeSec: 1.2,
        mode: 'kuthu_dance',
        expression: expr,
        vfx: resolveAutoVfx('kuthu_dance', expr),
        isSpeaking: false,
      });
      expect(xml).toContain('<svg');
      expect(xml).not.toContain('NaN');
    }
  });

  it('validates new poses, expressions, and comic VFX against schemas/skit.schema.json', () => {
    const schemaPath = path.resolve(process.cwd(), 'schemas', 'skit.schema.json');
    const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf-8')) as {
      properties: {
        beats: {
          items: {
            properties: {
              expression: { enum: string[] };
              pose: { enum: string[] };
              vfx: { items: { enum: string[] } };
            };
          };
        };
      };
    };

    const poseEnum = new Set(schema.properties.beats.items.properties.pose.enum);
    const exprEnum = new Set(schema.properties.beats.items.properties.expression.enum);
    const vfxEnum = new Set(schema.properties.beats.items.properties.vfx.items.enum);

    for (const p of REQUIRED_NEW_POSES) expect(poseEnum.has(p), `schema pose ${p}`).toBe(true);
    for (const e of REQUIRED_NEW_EXPRESSIONS) expect(exprEnum.has(e), `schema expr ${e}`).toBe(true);
    for (const v of REQUIRED_VFX) {
      expect(vfxEnum.has(v), `schema vfx ${v}`).toBe(true);
      expect(VALID_VFX.has(v), `VALID_VFX ${v}`).toBe(true);
    }

    const templatePath = path.resolve(process.cwd(), 'templates', 'exchange.json');
    const doc = JSON.parse(fs.readFileSync(templatePath, 'utf-8')) as SkitDocument;
    doc.beats[0].pose = 'slap';
    doc.beats[0].expression = 'angry';
    doc.beats[0].vfx = ['impact_star', 'anger_vein'];
    doc.beats[1].pose = 'kuthu_dance';
    doc.beats[1].expression = 'laughing';
    doc.beats[1].vfx = ['music_notes', 'dust_puff'];

    const report = validateSkitDocument(doc, new Set(['messenger', 'baker', 'captain', 'florist']));
    expect(report.ok).toBe(true);
    expect(report.errors).toEqual([]);

    // Invalid VFX should fail validation
    doc.beats[0].vfx = ['laser_beams' as unknown as typeof doc.beats[0]['vfx'] extends Array<infer T> ? T : never];
    const badReport = validateSkitDocument(doc, new Set(['messenger', 'baker', 'captain', 'florist']));
    expect(badReport.ok).toBe(false);
    expect(badReport.errors.some((err) => err.code === 'BEAT_VFX_INVALID')).toBe(true);
  });

  it('auto-triggers impact_star, hit_recoil listener reaction, and camera shake on slap beats', () => {
    const templatePath = path.resolve(process.cwd(), 'templates', 'exchange.json');
    const doc = JSON.parse(fs.readFileSync(templatePath, 'utf-8')) as SkitDocument;
    doc.beats[0].pose = 'slap';
    doc.beats[0].expression = 'angry';
    doc.beats[0].listenerReaction = undefined;
    doc.beats[0].camera = { shot: 'two_shot' };

    const timeline = compileSkitTimeline(doc, null);
    const beat = timeline.beats[0];
    expect(beat.vfx).toContain('impact_star');
    expect(beat.vfx).toContain('anger_vein');
    expect(beat.camera.shake).toBe(true);
    const listenerId = doc.cast.find((c) => c.id !== beat.speaker)!.id;
    expect(beat.reactions[listenerId]).toBe('hit_recoil');

    const shake = computeImpactShake('slap', beat.vfx, 0.08, 1080);
    expect(Math.hypot(shake.x, shake.y)).toBeGreaterThan(0);
  });
});
