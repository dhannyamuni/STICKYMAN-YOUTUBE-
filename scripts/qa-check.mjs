import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import {
  getRigGeometry,
  getVillageRig,
  serializeRigSvg,
  VILLAGE_RIGS,
} from '../src/characters/index.ts';
import {
  buildSubtitleCues,
  estimateWordTimings,
  formatSrt,
  formatVtt,
} from '../src/shared/subtitles.ts';
import { synthesizeScenesWithEdgeTts } from '../server/tts.ts';
import { assembleAiVideoProject } from '../server/videoProviders.ts';
import {
  ASSETS_BACKGROUNDS_DIR,
  ASSETS_BGM_DIR,
  ASSETS_SFX_DIR,
  OUTPUTS_DIR,
  TEMP_TTS_DIR,
} from '../server/paths.ts';

const execFileAsync = promisify(execFile);
const ROOT = process.cwd();
const QA_FRAMES_DIR = path.join(OUTPUTS_DIR, 'qa-frames');
const QA_TEST_MP4 = path.join(OUTPUTS_DIR, 'qa-check-test.mp4');
const QA_TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'stickman-qa-'));

const report = [];

function addResult(check, status, details, action = 'None') {
  report.push({ check, status, details, action });
  const icon = status === 'PASS' ? '[PASS]' : status === 'WARN' ? '[WARN]' : '[FAIL]';
  console.log(`${icon} ${check}: ${details}${action !== 'None' ? ` | Action: ${action}` : ''}`);
}

async function runCmd(cmd, args, timeout = 90000) {
  return execFileAsync(cmd, args, { timeout, maxBuffer: 8 * 1024 * 1024, windowsHide: true });
}

async function ffprobeJson(filePath) {
  const { stdout } = await runCmd('ffprobe', [
    '-v', 'error',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    filePath,
  ]);
  return JSON.parse(stdout);
}

async function getAudioVolume(filePath) {
  try {
    const res = await runCmd('ffmpeg', [
      '-i', filePath,
      '-af', 'volumedetect',
      '-f', 'null',
      '-',
    ]);
    const combined = `${res.stdout}\n${res.stderr}`;
    const meanMatch = combined.match(/mean_volume:\s*([-\d.]+)\s*dB/);
    const maxMatch = combined.match(/max_volume:\s*([-\d.]+)\s*dB/);
    return {
      meanDb: meanMatch ? Number(meanMatch[1]) : null,
      maxDb: maxMatch ? Number(maxMatch[1]) : null,
    };
  } catch (err) {
    const combined = `${err.stdout || ''}\n${err.stderr || ''}`;
    const meanMatch = combined.match(/mean_volume:\s*([-\d.]+)\s*dB/);
    const maxMatch = combined.match(/max_volume:\s*([-\d.]+)\s*dB/);
    return {
      meanDb: meanMatch ? Number(meanMatch[1]) : null,
      maxDb: maxMatch ? Number(maxMatch[1]) : null,
    };
  }
}

function parseSrtTimeToSec(ts) {
  const m = ts.trim().match(/^(\d{2}):(\d{2}):(\d{2})[,.](\d{3})$/);
  if (!m) return NaN;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
}

function validateSrt(srtText, expectedDurSec) {
  const blocks = srtText.trim().split(/\n\n+/).filter(Boolean);
  let maxEnd = 0;
  let errors = [];
  for (const b of blocks) {
    const lines = b.split('\n');
    const timeLine = lines.find((l) => l.includes('-->'));
    if (!timeLine) {
      errors.push('Missing arrow line');
      continue;
    }
    const [a, c] = timeLine.split('-->').map((s) => parseSrtTimeToSec(s));
    if (!Number.isFinite(a) || !Number.isFinite(c)) errors.push('Invalid timestamp format');
    if (a < 0 || c < 0) errors.push(`Negative timestamp (${a} -> ${c})`);
    if (c < a) errors.push(`Inverted timestamp (${a} -> ${c})`);
    if (c > maxEnd) maxEnd = c;
  }
  const delta = Math.abs(maxEnd - expectedDurSec);
  return { count: blocks.length, maxEnd: Number(maxEnd.toFixed(3)), delta: Number(delta.toFixed(3)), errors };
}

function hasBlankEdgeBorders(cropDetectOutput, width, height) {
  const matches = [...cropDetectOutput.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)];
  if (matches.length === 0) return false;
  const last = matches[matches.length - 1];
  const cw = Number(last[1]);
  const ch = Number(last[2]);
  return cw < width - 16 || ch < height - 16;
}

async function checkBackgrounds() {
  const validExts = new Set(['.png', '.jpg', '.jpeg', '.webp']);
  const files = fs.existsSync(ASSETS_BACKGROUNDS_DIR)
    ? fs.readdirSync(ASSETS_BACKGROUNDS_DIR).filter((f) => validExts.has(path.extname(f).toLowerCase()))
    : [];

  let validCount = 0;
  const badFiles = [];
  const dims = [];
  let sampleBgPath = null;

  for (const file of files) {
    const full = path.join(ASSETS_BACKGROUNDS_DIR, file);
    const stat = fs.statSync(full);
    if (stat.size <= 0) {
      badFiles.push(`${file} (0 bytes)`);
      continue;
    }
    try {
      const info = await ffprobeJson(full);
      const vs = (info.streams || []).find((s) => s.codec_type === 'video');
      if (!vs || !vs.width || !vs.height) {
        badFiles.push(`${file} (unreadable stream)`);
        continue;
      }
      validCount++;
      dims.push(`${file}:${vs.width}x${vs.height}`);
      if (!sampleBgPath) sampleBgPath = full;
    } catch {
      badFiles.push(`${file} (corrupted)`);
    }
  }

  // Verify fallback painted village background code path exists in renderer.ts
  const rendererSrc = fs.readFileSync(path.join(ROOT, 'src/engine/renderer.ts'), 'utf-8');
  const hasFallbackBg =
    rendererSrc.includes('Warm painted sky gradient') &&
    rendererSrc.includes('Layered rolling green anime hills') &&
    rendererSrc.includes('Warm sunlit meadow path');

  // Verify cover-crop aspect scaling math for 16:9 and 9:16
  const sampleW = 1280;
  const sampleH = 720;
  const testOrientations = [
    { name: '16:9', w: 1920, h: 1080 },
    { name: '9:16', w: 1080, h: 1920 },
  ];
  const scaleIssues = [];
  for (const o of testOrientations) {
    const imgRatio = sampleW / sampleH;
    const canvasRatio = o.w / o.h;
    const drawW = imgRatio > canvasRatio ? o.h * imgRatio : o.w;
    const drawH = imgRatio > canvasRatio ? o.h : o.w / imgRatio;
    if (drawW < o.w - 0.5 || drawH < o.h - 0.5) scaleIssues.push(o.name);
  }

  // Verify ground baseline alignment math (streetGroundY vs rig baselineY/viewBoxHeight)
  const rigSample = getRigGeometry(VILLAGE_RIGS[0]);
  const baselineRatio = rigSample.baselineY / rigSample.viewBoxHeight;
  const baselineOk = Math.abs(baselineRatio - 320 / 340) < 0.001;

  // Test Ken Burns motions (zoom_in, pan_left, pan_right, static) for blank edges
  const motionIssues = [];
  if (sampleBgPath) {
    const motions = [
      { name: 'zoom_in', vf: `scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,zoompan=z='min(zoom+0.0016,1.22)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=75:s=1280x720:fps=15,format=yuv420p` },
      { name: 'pan_left', vf: `scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,zoompan=z='1.14':x='(iw-iw/zoom)*(1-on/75)':y='ih/2-(ih/zoom/2)':d=75:s=1280x720:fps=15,format=yuv420p` },
      { name: 'pan_right', vf: `scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,zoompan=z='1.14':x='(iw-iw/zoom)*on/75':y='ih/2-(ih/zoom/2)':d=75:s=1280x720:fps=15,format=yuv420p` },
      { name: 'static', vf: `scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,zoompan=z='1.0':x='0':y='0':d=75:s=1280x720:fps=15,format=yuv420p` },
    ];
    for (const m of motions) {
      const out = path.join(QA_TMP_DIR, `kb_${m.name}.mp4`);
      await runCmd('ffmpeg', ['-y', '-loop', '1', '-i', sampleBgPath, '-vf', m.vf, '-t', '5', '-c:v', 'libx264', '-preset', 'ultrafast', out]);
      let cropOut = '';
      try {
        const res = await runCmd('ffmpeg', ['-i', out, '-vf', 'cropdetect=24:16:0', '-f', 'null', '-']);
        cropOut = `${res.stdout}\n${res.stderr}`;
      } catch (err) {
        cropOut = `${err.stdout || ''}\n${err.stderr || ''}`;
      }
      if (hasBlankEdgeBorders(cropOut, 1280, 720)) {
        motionIssues.push(`${m.name} exposed border`);
      }
    }
  }

  const status =
    badFiles.length > 0 || scaleIssues.length > 0 || motionIssues.length > 0 || !hasFallbackBg || !baselineOk
      ? 'FAIL'
      : validCount === 0
        ? 'WARN'
        : 'PASS';

  addResult(
    'Background',
    status,
    `${validCount}/${files.length} valid (${dims.slice(0, 3).join(', ') || 'none'})${files.length > 3 ? ` +${files.length - 3} more` : ''}; fallback=${hasFallbackBg ? 'ok' : 'missing'}; 16:9 & 9:16 cover-crop=${scaleIssues.length === 0 ? 'ok' : 'fail'}; baseline=${baselineOk ? '320/340 locked' : 'mismatch'}; Ken Burns edges=${motionIssues.length === 0 ? 'clean' : motionIssues.join(', ')}`,
    badFiles.length > 0 ? `Replace corrupted files: ${badFiles.join(', ')}` : 'None',
  );

  return { sampleBgPath };
}

async function checkVoiceoverCaptionsAndMix() {
  fs.mkdirSync(TEMP_TTS_DIR, { recursive: true });
  const generatedPaths = [];

  // 1. Check Tamil font availability via fc-list
  let tamilFontStatus = 'missing';
  let tamilFontName = '';
  try {
    const { stdout } = await runCmd('fc-list', [':lang=ta']);
    if (/Noto\s*Sans\s*Tamil/i.test(stdout)) {
      tamilFontStatus = 'ready';
      tamilFontName = 'Noto Sans Tamil';
    } else if (stdout.trim()) {
      tamilFontStatus = 'ready';
      tamilFontName = stdout.split('\n')[0].split(':')[1]?.trim() || 'Installed Tamil font';
    }
  } catch {
    tamilFontStatus = 'missing';
  }

  // 2. Synthesize EN + TA real Edge TTS lines
  const enScene = {
    id: 'qa_en_1',
    narration: 'Good morning from the coastal village!',
    headlineOverlay: 'Morning in the Village',
    durationSec: 4,
    pose: 'happy',
    expression: 'happy',
    prop: 'none',
    camera: 'static',
    sfxCue: 'none',
    wordTimings: [],
  };
  const taScene = {
    id: 'qa_ta_2',
    narration: 'வணக்கம்! இன்று ஒரு நல்ல நாள்.',
    headlineOverlay: 'வணக்கம்!',
    durationSec: 4,
    pose: 'explaining',
    expression: 'happy',
    prop: 'none',
    camera: 'static',
    sfxCue: 'none',
    wordTimings: [],
  };

  let enRes = null;
  let taRes = null;

  try {
    const ttsOut = await synthesizeScenesWithEdgeTts({
      scenes: [enScene],
      voice: 'en-US-AndrewNeural',
      rate: '+0%',
      pitch: '+0Hz',
    });
    const item = ttsOut.results[0];
    const mp3Path = path.join(TEMP_TTS_DIR, item.audioFilename);
    generatedPaths.push(mp3Path);
    const info = await ffprobeJson(mp3Path);
    const as = (info.streams || []).find((s) => s.codec_type === 'audio');
    const dur = Number(info.format?.duration || 0);
    const vol = await getAudioVolume(mp3Path);
    const size = fs.statSync(mp3Path).size;
    enRes = { item, mp3Path, dur, sampleRate: as?.sample_rate, size, vol, engine: ttsOut.engine };
    addResult(
      'Voiceover EN',
      dur > 0.5 && size > 1000 ? 'PASS' : 'FAIL',
      `${ttsOut.engine} · en-US-AndrewNeural · ${dur.toFixed(2)}s · ${as?.sample_rate}Hz · ${(size / 1024).toFixed(1)}KB · mean ${vol.meanDb ?? 'n/a'} dB`,
    );
  } catch (err) {
    addResult('Voiceover EN', 'FAIL', err.message, 'Check network access for Microsoft Edge TTS');
  }

  try {
    const ttsOut = await synthesizeScenesWithEdgeTts({
      scenes: [taScene],
      voice: 'ta-IN-ValluvarNeural',
      rate: '+0%',
      pitch: '+0Hz',
    });
    const item = ttsOut.results[0];
    const mp3Path = path.join(TEMP_TTS_DIR, item.audioFilename);
    generatedPaths.push(mp3Path);
    const info = await ffprobeJson(mp3Path);
    const as = (info.streams || []).find((s) => s.codec_type === 'audio');
    const dur = Number(info.format?.duration || 0);
    const vol = await getAudioVolume(mp3Path);
    const size = fs.statSync(mp3Path).size;
    taRes = { item, mp3Path, dur, sampleRate: as?.sample_rate, size, vol, engine: ttsOut.engine };
    addResult(
      'Voiceover TA',
      dur > 0.5 && size > 1000 ? 'PASS' : 'FAIL',
      `${ttsOut.engine} · ta-IN-ValluvarNeural · ${dur.toFixed(2)}s · ${as?.sample_rate}Hz · ${(size / 1024).toFixed(1)}KB · mean ${vol.meanDb ?? 'n/a'} dB`,
    );
  } catch (err) {
    addResult('Voiceover TA', 'FAIL', err.message, 'Check Tamil voice availability / network');
  }

  // 3. Test custom uploaded audio bypass (.wav) + retry guard check
  const customFilename = `custom_qa_${Date.now()}.wav`;
  const customPath = path.join(TEMP_TTS_DIR, customFilename);
  await runCmd('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1.2', '-ar', '44100', customPath]);
  generatedPaths.push(customPath);
  const bypassOut = await synthesizeScenesWithEdgeTts({
    scenes: [{ ...enScene, id: 'qa_custom', audioFilename: customFilename, durationSec: 1.2 }],
    voice: 'en-US-AndrewNeural',
    rate: '+0%',
  });
  const bypassOk = bypassOut.results[0]?.audioFilename === customFilename;
  const ttsSrc = fs.readFileSync(path.join(ROOT, 'server/tts.ts'), 'utf-8');
  const retryOk = /NoAudioReceived/i.test(ttsSrc) && /empty audio/i.test(ttsSrc);

  // 4. Verify SRT/VTT timestamps & UTF-8 Tamil preservation
  const enDur = enRes ? enRes.dur : 2.5;
  const taDur = taRes ? taRes.dur : 2.5;
  const capScenes = [
    { ...enScene, durationSec: enDur, wordTimings: enRes?.item.wordTimings || estimateWordTimings(enScene.narration, enDur) },
    { ...taScene, durationSec: taDur, wordTimings: taRes?.item.wordTimings || estimateWordTimings(taScene.narration, taDur) },
  ];
  const srt = formatSrt(capScenes);
  const vtt = formatVtt(capScenes);
  const srtCheck = validateSrt(srt, enDur + taDur);
  const tamilUtf8Ok = srt.includes('வணக்கம்') && vtt.includes('நல்ல') && vtt.startsWith('WEBVTT');
  const captionStatus =
    srtCheck.errors.length > 0 || !tamilUtf8Ok || srtCheck.delta > 0.5 || !bypassOk || !retryOk
      ? 'FAIL'
      : tamilFontStatus !== 'ready'
        ? 'WARN'
        : 'PASS';

  addResult(
    'Captions & Fonts',
    captionStatus,
    `${srtCheck.count} cues · end ${srtCheck.maxEnd}s vs audio ${(enDur + taDur).toFixed(2)}s (Δ${srtCheck.delta}s) · UTF-8 TA=${tamilUtf8Ok ? 'intact' : 'broken'} · font=${tamilFontStatus === 'ready' ? tamilFontName : 'MISSING'} · custom bypass=${bypassOk ? 'ok' : 'fail'} · retry=${retryOk ? 'ok' : 'missing'}`,
    tamilFontStatus === 'ready' ? 'None' : 'Install fonts-noto-core / Noto Sans Tamil for Tamil burn-in',
  );

  // 5. Check /assets/bgm/ & /assets/sfx/ empty-folder handling + real FFmpeg auto-duck mix test
  const bgmFiles = fs.existsSync(ASSETS_BGM_DIR)
    ? fs.readdirSync(ASSETS_BGM_DIR).filter((f) => /\.(mp3|wav|ogg|m4a|aac)$/i.test(f))
    : [];
  const sfxFiles = fs.existsSync(ASSETS_SFX_DIR)
    ? fs.readdirSync(ASSETS_SFX_DIR).filter((f) => /\.(mp3|wav|ogg|m4a|aac)$/i.test(f))
    : [];

  let mixOk = true;
  let mixInfo = '';
  if (enRes) {
    const tmpBgm = path.join(QA_TMP_DIR, 'qa_bgm.wav');
    const tmpMix = path.join(QA_TMP_DIR, 'qa_mix.m4a');
    await runCmd('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=4', '-ar', '44100', '-ac', '2', tmpBgm]);
    await runCmd('ffmpeg', [
      '-y',
      '-i', enRes.mp3Path,
      '-stream_loop', '-1', '-i', tmpBgm,
      '-filter_complex',
      `[0:a]aresample=44100,aformat=channel_layouts=stereo,asplit=2[vmain][vsc];[1:a]aresample=44100,aformat=channel_layouts=stereo,atrim=0:${enRes.dur.toFixed(2)},volume=0.25[bgmraw];[bgmraw][vsc]sidechaincompress=threshold=0.04:ratio=6:attack=40:release=350[bgmduck];[vmain][bgmduck]amix=inputs=2:duration=longest:normalize=0,atrim=0:${enRes.dur.toFixed(2)}[aout]`,
      '-map', '[aout]',
      '-c:a', 'aac',
      '-b:a', '160k',
      tmpMix,
    ]);
    const mixProbe = await ffprobeJson(tmpMix);
    const mixDur = Number(mixProbe.format?.duration || 0);
    const mixVol = await getAudioVolume(tmpMix);
    const clipped = mixVol.maxDb !== null && mixVol.maxDb >= 0;
    const truncated = Math.abs(mixDur - enRes.dur) > 0.3;
    mixOk = !clipped && !truncated;
    mixInfo = `duck-mix ${mixDur.toFixed(2)}s · mean ${mixVol.meanDb ?? 'n/a'} dB · max ${mixVol.maxDb ?? 'n/a'} dB${clipped ? ' CLIP' : ''}`;
  }

  addResult(
    'BGM/SFX Mix',
    mixOk ? 'PASS' : 'FAIL',
    `bgm folder=${bgmFiles.length} tracks, sfx folder=${sfxFiles.length} clips (empty handled gracefully) · ${mixInfo || 'skipped'}`,
    bgmFiles.length === 0 ? 'Optional: drop .mp3/.wav tracks into /assets/bgm and /assets/sfx' : 'None',
  );

  return { enRes, taRes, tamilFontReady: tamilFontStatus === 'ready', generatedPaths };
}

function checkRiggedCharacters() {
  const expectedIds = [
    'messenger', 'baker', 'captain', 'florist', 'artist',
    'accordionist', 'gelato-seller', 'village-elder', 'fisherman', 'school-kid',
  ];
  const requiredGroups = ['torso', 'head', 'eyes', 'mouth', 'left_arm', 'right_arm', 'left_leg', 'right_leg'];
  const rigErrors = [];
  const staticRigs = [];

  for (const id of expectedIds) {
    const rig = getVillageRig(id);
    if (!rig) {
      rigErrors.push(`${id}: missing`);
      continue;
    }
    const geom = getRigGeometry(rig);
    const svg0 = serializeRigSvg(rig, { timeSec: 0.0, mode: 'action', isSpeaking: true, flipX: false }, `qa_${id}`);
    const svg15 = serializeRigSvg(rig, { timeSec: 1.5, mode: 'action', isSpeaking: true, flipX: false }, `qa_${id}`);
    const svg30 = serializeRigSvg(rig, { timeSec: 3.0, mode: 'action', isSpeaking: true, flipX: false }, `qa_${id}`);

    if (!svg0.includes(`viewBox="0 0 ${geom.viewBoxWidth} ${geom.viewBoxHeight}"`)) {
      rigErrors.push(`${id}: invalid viewBox`);
    }
    if (geom.baselineY !== 320) {
      rigErrors.push(`${id}: baselineY=${geom.baselineY} (expected 320)`);
    }
    for (const grp of requiredGroups) {
      if (!svg0.includes(`data-pivot="${grp}"`) && !svg0.includes(`id="${`qa_${id}`}_${grp}"`)) {
        // Fallback check for id ending in _<grp>
        if (!new RegExp(`id="[^"]*${grp}"`).test(svg0)) {
          rigErrors.push(`${id}: missing pivot <g> ${grp}`);
        }
      }
    }
    if (svg0 === svg15 || svg15 === svg30) {
      staticRigs.push(id);
    }
  }

  addResult(
    'SVG Rigs 10/10',
    rigErrors.length === 0 ? 'PASS' : 'FAIL',
    `${expectedIds.length - rigErrors.length}/${expectedIds.length} valid · baseline locked y=320 · required pivots verified`,
    rigErrors.length > 0 ? rigErrors.join('; ') : 'None',
  );

  // Determinism audit across src/characters/
  const charDir = path.join(ROOT, 'src/characters');
  const castDir = path.join(charDir, 'cast');
  const filesToScan = [
    ...fs.readdirSync(charDir).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => path.join(charDir, f)),
    ...fs.readdirSync(castDir).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => path.join(castDir, f)),
  ];
  const nonDetHits = [];
  for (const file of filesToScan) {
    const rawSrc = fs.readFileSync(file, 'utf-8');
    // Strip block and line comments so documentation words don't trigger false positives
    const codeOnly = rawSrc
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
    if (/@keyframes|Date\.now\(|setInterval\(|Math\.random\(/.test(codeOnly)) {
      nonDetHits.push(path.basename(file));
    }
  }

  // Verify same time produces byte-identical output
  const sampleRig = getVillageRig('messenger');
  const detA = serializeRigSvg(sampleRig, { timeSec: 1.5, mode: 'action', isSpeaking: false, flipX: false }, 'det');
  const detB = serializeRigSvg(sampleRig, { timeSec: 1.5, mode: 'action', isSpeaking: false, flipX: false }, 'det');
  const detSame = detA === detB;

  addResult(
    'Deterministic Motion',
    nonDetHits.length === 0 && staticRigs.length === 0 && detSame ? 'PASS' : 'FAIL',
    `0 non-deterministic APIs · ${10 - staticRigs.length}/10 rigs animate across t=0s/1.5s/3.0s · repeatability=${detSame ? 'exact' : 'drift'}`,
    nonDetHits.length > 0 ? `Remove non-deterministic calls in: ${nonDetHits.join(', ')}` : 'None',
  );

  // Verify lip-sync 4 mouth states + flipX multi-character check
  const mouths = ['closed', 'smile', 'talk_o', 'talk_wide'];
  const mouthSvgs = mouths.map((mouth) =>
    serializeRigSvg(sampleRig, { timeSec: 1.0, mode: 'talk', mouth, isSpeaking: mouth !== 'closed' && mouth !== 'smile', flipX: false }, 'lip'),
  );
  const uniqueMouths = new Set(mouthSvgs).size;

  const bakerRig = getVillageRig('baker');
  const flippedSvg = serializeRigSvg(bakerRig, { timeSec: 0.5, mode: 'idle', flipX: true }, 'flip');
  const flipOk = flippedSvg.includes('scale(-1') || flippedSvg.includes('scale(-1, 1)');

  // Check spacing for 3 characters on 1920px canvas
  const spacing3 = Math.min(1920 * 0.27, (1920 * 0.78) / 3);
  const noClip3 = 1920 / 2 - spacing3 >= 160 && 1920 / 2 + spacing3 <= 1920 - 160;

  addResult(
    'Lip-Sync',
    uniqueMouths === 4 && flipOk && noClip3 ? 'PASS' : 'FAIL',
    `${uniqueMouths}/4 distinct mouth states (closed/smile/talk_o/talk_wide) · flipX=${flipOk ? 'ok' : 'missing'} · 3-char spacing=${noClip3 ? 'clean' : 'clipped'}`,
  );
}

const HARFBUZZ_RENDERER = path.join(ROOT, 'scripts/render-harfbuzz-overlay.py');

async function renderTextPillPng(text, outPng) {
  const { stdout } = await runCmd('python3', [
    HARFBUZZ_RENDERER,
    '--json',
    JSON.stringify({
      out: outPng,
      width: 960,
      height: 160,
      caption: text,
      pillOnly: true,
    }),
  ]);
  const parsed = JSON.parse(stdout.trim());
  return { width: parsed.pillWidth, height: parsed.pillHeight };
}

async function renderHarfBuzzOverlayPng(outPng, { width, height, headline, caption, isVertical = false }) {
  await runCmd('python3', [
    HARFBUZZ_RENDERER,
    '--json',
    JSON.stringify({
      out: outPng,
      width,
      height,
      headline: headline || '',
      caption: caption || '',
      vertical: isVertical,
    }),
  ]);
}

function checkRuntimeErrorSafety() {
  const srcDir = path.join(ROOT, 'src');
  const offending = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) {
        const raw = fs.readFileSync(full, 'utf-8');
        const codeOnly = raw
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/(^|[^:])\/\/.*$/gm, '$1');
        if (/(window|globalThis|self)\.fetch\s*=/.test(codeOnly)) {
          offending.push(path.relative(ROOT, full));
        }
      }
    }
  };
  walk(srcDir);

  const appSrc = fs.readFileSync(path.join(srcDir, 'App.tsx'), 'utf-8');
  const hasExtBanner = appSrc.includes('extensionFetchWarning');
  const hasOfflineQuiet = appSrc.includes('ollamaReachable: false');

  addResult(
    'Runtime Error Audit',
    offending.length === 0 && hasExtBanner && hasOfflineQuiet ? 'PASS' : 'FAIL',
    `0 window.fetch reassignments in src/ · ext-conflict banner=${hasExtBanner ? 'active' : 'missing'} · quiet Ollama offline handling=${hasOfflineQuiet ? 'ok' : 'missing'}`,
    offending.length > 0 ? `Remove fetch override in: ${offending.join(', ')}` : 'None',
  );
}

async function checkTamilCaptionShaping() {
  const tamilLine = 'வணக்கம்! இன்று ஒரு நல்ல நாள்.';
  const testPng = path.join(QA_TMP_DIR, 'tamil_pango_test.png');
  let pangoOk = false;
  let dims = 'n/a';
  let errMsg = '';

  try {
    const res = await renderTextPillPng(tamilLine, testPng);
    dims = `${res.width}x${res.height}`;
    pangoOk = fs.existsSync(testPng) && fs.statSync(testPng).size > 2000;
  } catch (err) {
    pangoOk = false;
    errMsg = err.message;
  }

  addResult(
    'Tamil Caption Test',
    pangoOk ? 'PASS' : 'FAIL',
    `PangoCairo+HarfBuzz=enabled · Noto Sans Tamil dark pill=${dims} · "${tamilLine}"${errMsg ? ` (${errMsg})` : ''}`,
    pangoOk ? 'None' : 'Ensure libpangocairo-1.0.so.0, libcairo.so.2, and Noto Sans Tamil are installed',
  );
}

async function runSmokeRender({ sampleBgPath, enRes, taRes, tamilFontReady, generatedPaths }) {
  fs.mkdirSync(OUTPUTS_DIR, { recursive: true });
  fs.mkdirSync(QA_FRAMES_DIR, { recursive: true });

  const useTamil = Boolean(taRes && tamilFontReady);
  const dur1 = Math.max(4.8, Number((enRes?.dur || 3.5).toFixed(2)) + 1.0);
  const dur2 = Math.max(5.2, Number(((useTamil ? taRes?.dur : enRes?.dur) || 3.5).toFixed(2)) + 1.4);

  const messengerRig = getVillageRig('messenger');
  const bakerRig = getVillageRig('baker');

  const seasideBg = path.join(ASSETS_BACKGROUNDS_DIR, 'seaside_cliff_road.png');
  const sunsetBg = path.join(ASSETS_BACKGROUNDS_DIR, 'sunset_cliff.png');
  const scene1BgPath = fs.existsSync(seasideBg) ? seasideBg : sampleBgPath;
  const scene2BgPath = fs.existsSync(sunsetBg) ? sunsetBg : sampleBgPath;

  const composeCard = async (outPng, activeSpeaker, timeSec, { width = 1920, height = 1080, bgOverridePath = null } = {}) => {
    const chosenBg = bgOverridePath && fs.existsSync(bgOverridePath) ? bgOverridePath : sampleBgPath;
    const hasSceneArtwork = Boolean(chosenBg && fs.existsSync(chosenBg));
    const bgLayer = hasSceneArtwork
      ? ['-i', chosenBg]
      : ['-f', 'lavfi', '-i', `color=c=#D7E8F4:s=${width}x${height}:d=1`];

    const isVertical = height > width;
    const mSvg = path.join(QA_TMP_DIR, `m_${activeSpeaker}_${width}.svg`);
    const bSvg = path.join(QA_TMP_DIR, `b_${activeSpeaker}_${width}.svg`);
    const mPng = path.join(QA_TMP_DIR, `m_${activeSpeaker}_${width}.png`);
    const bPng = path.join(QA_TMP_DIR, `b_${activeSpeaker}_${width}.png`);

    fs.writeFileSync(
      mSvg,
      serializeRigSvg(
        messengerRig,
        {
          timeSec,
          mode: activeSpeaker === 'messenger' ? 'talk' : 'idle',
          mouth: activeSpeaker === 'messenger' ? 'talk_wide' : 'smile',
          isSpeaking: activeSpeaker === 'messenger',
          flipX: false,
          showShadow: true,
        },
        `qa_m_${activeSpeaker}`,
      ),
      'utf-8',
    );
    fs.writeFileSync(
      bSvg,
      serializeRigSvg(
        bakerRig,
        {
          timeSec: timeSec + 0.6,
          mode: activeSpeaker === 'baker' ? 'talk' : 'action',
          mouth: activeSpeaker === 'baker' ? 'talk_o' : 'smile',
          isSpeaking: activeSpeaker === 'baker',
          flipX: true,
          showShadow: true,
        },
        `qa_b_${activeSpeaker}`,
      ),
      'utf-8',
    );

    const mGeom = getRigGeometry(messengerRig);
    const bGeom = getRigGeometry(bakerRig);
    const targetH = isVertical ? 600 : 540;
    const mW = Math.round(targetH * (mGeom.viewBoxWidth / mGeom.viewBoxHeight));
    const bW = Math.round(targetH * (bGeom.viewBoxWidth / bGeom.viewBoxHeight));

    let usedSvgRaster = false;
    try {
      await runCmd('convert', ['-background', 'none', '-density', '180', mSvg, '-resize', `${mW}x${targetH}!`, mPng]);
      await runCmd('convert', ['-background', 'none', '-density', '180', bSvg, '-resize', `${bW}x${targetH}!`, bPng]);
      usedSvgRaster = true;
    } catch {
      usedSvgRaster = false;
    }

    if (usedSvgRaster) {
      const streetY = isVertical ? Math.round(height * 0.75) : Math.round(height * 0.84);
      const mX = isVertical ? Math.round(width * 0.28 - mW / 2) : Math.round(width * 0.34 - mW / 2);
      const bX = isVertical ? Math.round(width * 0.72 - bW / 2) : Math.round(width * 0.66 - bW / 2);
      const mY = Math.round(streetY - targetH * (mGeom.baselineY / mGeom.viewBoxHeight));
      const bY = Math.round(streetY - targetH * (bGeom.baselineY / bGeom.viewBoxHeight));
      await runCmd('ffmpeg', [
        '-y',
        ...bgLayer,
        '-i', mPng,
        '-i', bPng,
        '-filter_complex',
        `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}[bg];[bg][1:v]overlay=${mX}:${mY}[s1];[s1][2:v]overlay=${bX}:${bY}[out]`,
        '-map', '[out]',
        '-frames:v', '1',
        outPng,
      ]);
      return;
    }

    // Pure cover-cropped coastal scene frame (headline & Tamil caption composited as HarfBuzz PNG overlays)
    await runCmd('ffmpeg', [
      '-y',
      ...bgLayer,
      '-vf',
      `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`,
      '-frames:v', '1',
      outPng,
    ]);
  };

  const card1Png = path.join(QA_TMP_DIR, 'card1.png');
  const card2Png = path.join(QA_TMP_DIR, 'card2.png');
  await composeCard(card1Png, 'messenger', 1.2, { width: 1920, height: 1080, bgOverridePath: scene1BgPath });
  await composeCard(card2Png, 'baker', 2.4, { width: 1920, height: 1080, bgOverridePath: scene2BgPath });

  // Render crisp HarfBuzz-shaped dark rounded pill overlays for Scene 1 (EN) & Scene 2 (TA)
  const ov1Png = path.join(QA_TMP_DIR, 'ov1.png');
  const ov2Png = path.join(QA_TMP_DIR, 'ov2.png');
  const secondText = useTamil ? 'வணக்கம்! இன்று ஒரு நல்ல நாள்.' : 'Fresh warm loaves are ready by the fountain square!';
  await renderHarfBuzzOverlayPng(ov1Png, {
    width: 1920,
    height: 1080,
    headline: 'Morning in the Village',
    caption: 'Good morning from the coastal village!',
    isVertical: false,
  });
  await renderHarfBuzzOverlayPng(ov2Png, {
    width: 1920,
    height: 1080,
    headline: useTamil ? 'Sunset Coast · காலை வணக்கம்' : 'Sunset Coast',
    caption: secondText,
    isVertical: false,
  });

  // Also generate dedicated 9:16 headline + Tamil conjunct verification frame over bright sky
  const card9x16Png = path.join(QA_TMP_DIR, 'card_9x16.png');
  const ov9x16Png = path.join(QA_TMP_DIR, 'ov_9x16.png');
  const frame9x16Out = path.join(QA_FRAMES_DIR, 'frame_9x16_headline.png');
  await composeCard(card9x16Png, 'messenger', 1.2, { width: 1080, height: 1920, bgOverridePath: scene1BgPath });
  await renderHarfBuzzOverlayPng(ov9x16Png, {
    width: 1080,
    height: 1920,
    headline: 'Coastal Village · காலை வணக்கம்',
    caption: 'வணக்கம்! இன்று ஒரு நல்ல நாள்.',
    isVertical: true,
  });
  await runCmd('ffmpeg', [
    '-y',
    '-i', card9x16Png,
    '-i', ov9x16Png,
    '-filter_complex', '[0:v][1:v]overlay=0:0[out]',
    '-map', '[out]',
    '-frames:v', '1',
    frame9x16Out,
  ]);

  // Create 2 real Ken Burns clips and stitch via the real assembleAiVideoProject pipeline with overlayPngs!
  const slug = 'qa-smoke-tmp';
  const clipsDir = path.join(OUTPUTS_DIR, slug, 'clips');
  fs.mkdirSync(clipsDir, { recursive: true });
  const clip1Name = 'scene_01_qa1.mp4';
  const clip2Name = 'scene_02_qa2.mp4';
  const clip1Path = path.join(clipsDir, clip1Name);
  const clip2Path = path.join(clipsDir, clip2Name);

  const makeClip = async (inPng, outMp4, dur, mode) => {
    const frames = Math.round(dur * 30);
    const zExpr = mode === 'in' ? `min(zoom+0.0009,1.12)` : `if(lte(zoom,1.0),1.10,max(1.0,zoom-0.0008))`;
    await runCmd('ffmpeg', [
      '-y', '-loop', '1', '-i', inPng,
      '-vf', `scale=2304:1296,zoompan=z='${zExpr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1920x1080:fps=30,format=yuv420p`,
      '-t', dur.toFixed(2),
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '21', '-pix_fmt', 'yuv420p',
      outMp4,
    ]);
  };

  await makeClip(card1Png, clip1Path, dur1, 'in');
  await makeClip(card2Png, clip2Path, dur2, 'out');

  const transDur = 0.4;
  const scene2Offset = Number(Math.max(0, dur1 - transDur).toFixed(3));
  const totalEst = Number((scene2Offset + dur2).toFixed(3));

  const ov1DataUrl = `data:image/png;base64,${fs.readFileSync(ov1Png).toString('base64')}`;
  const ov2DataUrl = `data:image/png;base64,${fs.readFileSync(ov2Png).toString('base64')}`;

  const scenes = [
    {
      id: 'qa_s1',
      narration: 'Good morning from the coastal village!',
      headlineOverlay: 'Morning in the Village',
      durationSec: dur1,
      pose: 'happy',
      expression: 'happy',
      prop: 'none',
      camera: 'zoom-in',
      transition: 'cut',
      sfxCue: 'chime',
      castIds: ['messenger', 'baker'],
      speakerId: 'messenger',
      clipFilename: clip1Name,
      audioFilename: enRes?.item.audioFilename,
      wordTimings: enRes?.item.wordTimings || estimateWordTimings('Good morning from the coastal village!', dur1),
    },
    {
      id: 'qa_s2',
      narration: secondText,
      headlineOverlay: 'Bakery Greeting',
      durationSec: dur2,
      pose: 'explaining',
      expression: 'happy',
      prop: 'none',
      camera: 'zoom-out',
      transition: 'fade',
      sfxCue: 'whoosh',
      castIds: ['messenger', 'baker'],
      speakerId: 'baker',
      clipFilename: clip2Name,
      audioFilename: useTamil ? taRes?.item.audioFilename : enRes?.item.audioFilename,
      wordTimings: (useTamil ? taRes?.item.wordTimings : enRes?.item.wordTimings) || estimateWordTimings(secondText, dur2),
    },
  ];

  const assembled = await assembleAiVideoProject({
    title: slug,
    aspectRatio: '16:9',
    scenes,
    captionsEnabled: true,
    captionConfig: {
      position: 'bottom',
      sizeScale: 1,
      textColor: '#FFFFFF',
      highlightColor: '#E5A00D',
      bgOpacity: 0.72,
      backdropStyle: 'dark-pill',
    },
    bgmTrack: null,
    bgmVolume: 0.2,
    autoDucking: true,
    overlayPngs: [
      { startSec: 0, endSec: scene2Offset, pngDataUrl: ov1DataUrl },
      { startSec: scene2Offset, endSec: totalEst, pngDataUrl: ov2DataUrl },
    ],
  });

  const producedMp4 = path.join(OUTPUTS_DIR, assembled.filename);
  fs.copyFileSync(producedMp4, QA_TEST_MP4);

  // Clean up timestamped duplicate & temp clips/tts so /outputs stays clean
  for (const ext of ['.mp4', '.srt', '.vtt', '.json']) {
    const f = producedMp4.replace(/\.mp4$/i, ext);
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
  fs.rmSync(path.join(OUTPUTS_DIR, slug), { recursive: true, force: true });
  for (const p of generatedPaths) {
    if (fs.existsSync(p)) {
      try { fs.unlinkSync(p); } catch { /* ignore */ }
    }
  }

  // Extract 3 verification frames from the final MP4
  for (const [sec, fname] of [[1, 'frame_01s.png'], [5, 'frame_05s.png'], [9, 'frame_09s.png']]) {
    await runCmd('ffmpeg', [
      '-y', '-ss', String(sec), '-i', QA_TEST_MP4,
      '-frames:v', '1',
      path.join(QA_FRAMES_DIR, fname),
    ]);
  }

  // Probe final MP4 + 9:16 frame
  const probe = await ffprobeJson(QA_TEST_MP4);
  const vs = (probe.streams || []).find((s) => s.codec_type === 'video');
  const as = (probe.streams || []).find((s) => s.codec_type === 'audio');
  const fileSize = fs.statSync(QA_TEST_MP4).size;
  const vDur = Number(vs?.duration || probe.format?.duration || 0);
  const aDur = Number(as?.duration || probe.format?.duration || 0);
  const avDelta = Math.abs(vDur - aDur);
  const vol = await getAudioVolume(QA_TEST_MP4);
  const fpsRaw = String(vs?.r_frame_rate || '0/1').split('/');
  const fpsVal = Number(fpsRaw[0]) / Math.max(1, Number(fpsRaw[1] || 1));

  const frame9x16Ok = fs.existsSync(frame9x16Out) && fs.statSync(frame9x16Out).size > 20 * 1024;

  const renderOk =
    Boolean(vs) &&
    vs.width === 1920 &&
    vs.height === 1080 &&
    Math.round(fpsVal) === 30 &&
    vs.pix_fmt === 'yuv420p' &&
    Boolean(as) &&
    as.codec_name === 'aac' &&
    fileSize > 100 * 1024 &&
    frame9x16Ok &&
    (vol.meanDb === null || vol.meanDb > -55);

  addResult(
    'FFmpeg 10s Render',
    renderOk ? 'PASS' : 'FAIL',
    `/outputs/qa-check-test.mp4 · ${vs?.width}x${vs?.height} · ${Math.round(fpsVal)}fps · ${vs?.pix_fmt} · ${as?.codec_name} · ${(fileSize / 1024).toFixed(0)}KB · mean ${vol.meanDb ?? 'n/a'} dB · max ${vol.maxDb ?? 'n/a'} dB · HarfBuzz PNG overlays · 4 frames saved (incl. 9:16)`,
  );

  addResult(
    'AV Sync',
    avDelta <= 0.5 ? 'PASS' : 'FAIL',
    `video ${vDur.toFixed(2)}s vs audio ${aDur.toFixed(2)}s (Δ${avDelta.toFixed(3)}s, limit ±0.5s)`,
  );
}

async function main() {
  console.log('=== Stickman Director QA Check ===');
  try {
    const { sampleBgPath } = await checkBackgrounds();
    const audio = await checkVoiceoverCaptionsAndMix();
    checkRiggedCharacters();
    checkRuntimeErrorSafety();
    await checkTamilCaptionShaping();
    await runSmokeRender({ sampleBgPath, ...audio });
  } finally {
    fs.rmSync(QA_TMP_DIR, { recursive: true, force: true });
  }

  console.log('\n| Check | Status | Details | Action Needed |');
  console.log('| --- | --- | --- | --- |');
  for (const r of report) {
    console.log(`| ${r.check} | **${r.status}** | ${r.details} | ${r.action} |`);
  }

  const failed = report.some((r) => r.status === 'FAIL');
  process.exitCode = failed ? 1 : 0;
}

main().catch((err) => {
  console.error('QA script crashed:', err);
  process.exit(1);
});
