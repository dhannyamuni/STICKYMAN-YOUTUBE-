import type {
  Scene,
  SceneProp,
  StickmanExpression,
  StickmanPose,
  VillageCameraShot,
  VillageCharacter,
  VillageSettingId,
} from '../../shared/types.ts';
import {
  estimateWordTimings,
  isMetadataOnlyLine,
  sanitizeHeadlineText,
  sanitizeSpokenAndCaptionText,
} from '../../shared/subtitles.ts';

const SETTING_ORDER: VillageSettingId[] = [
  'coastal_alley',
  'fountain_square',
  'seaside_cliff_road',
  'harbour',
  'cottage_gate',
  'sunset_cliff',
];

const POSE_KEYWORDS: Array<{ re: RegExp; pose: StickmanPose; expression: StickmanExpression; prop: SceneProp }> = [
  { re: /\b(idea|discover|realize|think|wonder|secret|note|letter)\b/i, pose: 'thinking', expression: 'focused', prop: 'lightbulb' },
  { re: /\b(run|race|hurry|fast|ride|bicycle|deliver|rush)\b/i, pose: 'running', expression: 'happy', prop: 'rocket' },
  { re: /\b(look|point|watch|see|harbour|horizon|cliff|telescope)\b/i, pose: 'pointing', expression: 'surprised', prop: 'speech-bubble' },
  { re: /\b(celebrat|cheer|laugh|music|accordion|party|gelato|smile|joy)\b/i, pose: 'celebrating', expression: 'happy', prop: 'none' },
  { re: /\b(bake|bread|market|money|sell|shop|coin|basket|flower)\b/i, pose: 'happy', expression: 'happy', prop: 'coin-stack' },
  { re: /\b(wait|time|sunset|evening|old|elder|morning|clock)\b/i, pose: 'idle', expression: 'neutral', prop: 'clock' },
];

export function parseScriptOffline(params: {
  topic: string;
  script: string;
  targetDurationSec: number;
  activeCast: VillageCharacter[];
}): { title?: string; scenes: Scene[] } {
  const rawSource = params.script.trim() || params.topic.trim();
  const baseLines = rawSource
    .split(/\n+/)
    .map((block) => block.trim())
    .filter((block) => block.length > 0 && !isMetadataOnlyLine(block))
    .flatMap((block) => block.split(/(?<=[.!?])\s+/))
    .map((line) => line.trim())
    .filter((line) => line.length >= 4 && !isMetadataOnlyLine(line) && sanitizeSpokenAndCaptionText(line).length >= 2);

  const lines =
    baseLines.length > 0
      ? baseLines
      : [
          `Morning arrives in the sunlit Mediterranean coastal village.`,
          `Our story begins with ${sanitizeSpokenAndCaptionText(params.topic) || 'a warm breeze along the cobblestone lane'}.`,
          `Everyone gathers near the fountain square to share the news.`,
          `By golden sunset, the whole village smiles over the seaside cliffs.`,
        ];

  const maxScenes = params.targetDurationSec <= 30 ? 6 : params.targetDurationSec <= 60 ? 10 : 16;
  const trimmed = lines.slice(0, maxScenes);
  const perSceneDur = Number(
    Math.max(3, Math.min(8.5, params.targetDurationSec / Math.max(1, trimmed.length))).toFixed(1),
  );
  const stamp = Date.now();
  const castPool = params.activeCast.length > 0 ? params.activeCast : [];

  const scenes: Scene[] = trimmed.map((line, idx) => {
    const matched = POSE_KEYWORDS.find((k) => k.re.test(line));
    const leadChar = castPool.length > 0 ? castPool[idx % castPool.length] : undefined;
    const secondChar =
      castPool.length > 1 && idx % 2 === 1 ? castPool[(idx + 1) % castPool.length] : undefined;
    const castIds = secondChar && leadChar ? [leadChar.id, secondChar.id] : leadChar ? [leadChar.id] : ['messenger'];
    const setting = SETTING_ORDER[idx % SETTING_ORDER.length];
    const villageCamera: VillageCameraShot =
      idx === 0
        ? 'wide_establishing'
        : idx === trimmed.length - 1
          ? 'sunset_pan'
          : idx % 3 === 2
            ? 'closeup_prop'
            : 'medium_tracking';

    // Detect explicit speaker prefix like "Baker: Fresh loaves!" before stripping it from narration
    const speakerMatch = line.match(/^([A-Za-z\s]{2,20}):\s+(.+)$/);
    let speakerId = leadChar?.id || 'narrator';
    if (speakerMatch) {
      const candidate = speakerMatch[1].trim().toLowerCase();
      const found = castPool.find((c) => c.name.toLowerCase().includes(candidate) || c.id.includes(candidate));
      if (found) {
        speakerId = found.id;
      }
    }
    const narration = sanitizeSpokenAndCaptionText(line) || line.trim();

    const headlineOverlay = sanitizeHeadlineText(
      narration
        .split(/\s+/)
        .slice(0, 4)
        .join(' ')
        .replace(/[.,!?;:"']+$/, ''),
      42,
    );

    return {
      id: `scene-offline-${stamp}-${idx + 1}`,
      narration,
      headlineOverlay: headlineOverlay || `Scene ${idx + 1}`,
      durationSec: perSceneDur,
      pose: matched?.pose || leadChar?.defaultPose || (idx % 2 === 0 ? 'explaining' : 'happy'),
      expression: matched?.expression || 'happy',
      prop: matched?.prop || 'speech-bubble',
      camera: idx === 0 ? 'zoom-in' : idx === trimmed.length - 1 ? 'zoom-out' : 'pan-right',
      castIds,
      speakerId,
      setting,
      villageCamera,
      cameraShot: villageCamera.replace(/_/g, ' '),
      transition: idx === 0 ? 'cut' : 'fade',
      sfxCue: idx === 0 ? 'chime' : idx % 2 === 1 ? 'whoosh' : 'pop',
      visualPrompt: `${leadChar?.name || 'Village character'} in ${setting.replace(/_/g, ' ')}, performing: ${narration.slice(0, 140)}`,
      sfxPrompt: 'soft coastal breeze, cobblestone footsteps, distant gulls',
      wordTimings: estimateWordTimings(narration, perSceneDur),
    };
  });

  const title = (params.topic.trim() || lines[0].split(/\s+/).slice(0, 5).join(' ')).slice(0, 70);
  return { title, scenes };
}
