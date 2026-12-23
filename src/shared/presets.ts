import type {
  AspectRatio,
  CameraMove,
  CaptionConfig,
  ExportQuality,
  Project,
  Scene,
  SceneCharacter,
  SceneProp,
  SceneTransition,
  StickmanExpression,
  StickmanPose,
  VisualStyle,
} from './types.ts';
import { estimateWordTimings } from './subtitles.ts';

/**
 * Detects an explicit aspect-ratio intent from a user topic/script prompt
 * (e.g., "9:16", "Vertical Short", "YouTube Shorts", or "16:9 landscape").
 */
export function detectRequestedAspectRatio(text: string): AspectRatio | null {
  const cleaned = text.trim();
  if (!cleaned) return null;
  const wantsVertical =
    /\b9\s*[:x/]\s*16\b|\bvertical(?:\s+shorts?|\s+videos?)?\b|\byoutube\s+shorts?\b|\bshorts\b|\bportrait(?:\s+(?:video|format|mode))?\b|\breels?\b|\btiktok\b/i.test(
      cleaned,
    );
  const wantsLandscape =
    /\b16\s*[:x/]\s*9\b|\blandscape\b|\bhorizontal\b|\bwidescreen\b|\byoutube\s+videos?\b/i.test(
      cleaned,
    );

  // Explicit numeric aspect ratio always wins when both appear
  if (/\b16\s*[:x/]\s*9\b/i.test(cleaned)) return '16:9';
  if (/\b9\s*[:x/]\s*16\b/i.test(cleaned)) return '9:16';

  if (wantsLandscape && !wantsVertical) return '16:9';
  if (wantsVertical) return '9:16';
  if (wantsLandscape) return '16:9';
  return null;
}

export const TAMIL_SCRIPT_RE = /[\u0B80-\u0BFF]/;
export const DEFAULT_TAMIL_VOICE = 'ta-IN-ValluvarNeural';

/**
 * Returns true when text contains Tamil Unicode script (U+0B80–U+0BFF)
 * or explicitly asks for Tamil / Kongu Tamil dialogue.
 */
export function detectTamilContent(text: string): boolean {
  if (!text) return false;
  if (TAMIL_SCRIPT_RE.test(text)) return true;
  return /\b(?:kongu\s+|madurai\s+|chennai\s+|spoken\s+)?tamil\b|\btamil\s+(?:script|dialogue|narration|short|comedy|skit)\b/i.test(
    text,
  );
}

/**
 * Checks whether a project's script, topic, or scenes require Tamil TTS voiceover.
 */
export function shouldUseTamilVoice(
  project: Pick<Project, 'topic' | 'rawScript' | 'scenes'>,
): boolean {
  if (detectTamilContent(`${project.topic || ''}\n${project.rawScript || ''}`)) {
    return true;
  }
  return project.scenes.some(
    (s) => TAMIL_SCRIPT_RE.test(s.narration || '') || TAMIL_SCRIPT_RE.test(s.headlineOverlay || ''),
  );
}

export const VISUAL_STYLES: Array<{
  id: VisualStyle;
  label: string;
  short: string;
  description: string;
}> = [
  {
    id: 'stickman-bw',
    label: 'Classic B&W',
    short: 'B&W',
    description: 'High-contrast white stickman on obsidian stage with smooth limb interpolation and 3-state mouth sync.',
  },
  {
    id: 'whiteboard',
    label: 'Whiteboard',
    short: 'Ink',
    description: 'Stroke-by-stroke hand-drawn black ink on textured warm paper with an animated marker nib.',
  },
  {
    id: 'retro-crt',
    label: 'Retro CRT',
    short: 'CRT',
    description: 'Phosphor line-art stage with subtle horizontal scanlines, vignette, and light film grain.',
  },
];

export const STICKMAN_POSES: Array<{ id: StickmanPose; label: string }> = [
  { id: 'idle', label: 'Idle' },
  { id: 'walking', label: 'Walking' },
  { id: 'sitting', label: 'Sitting' },
  { id: 'happy', label: 'Happy' },
  { id: 'sad', label: 'Sad' },
  { id: 'angry', label: 'Angry' },
  { id: 'thinking', label: 'Thinking' },
  { id: 'shocked', label: 'Shocked' },
  { id: 'pointing', label: 'Pointing' },
  { id: 'running', label: 'Running' },
  { id: 'explaining', label: 'Explaining' },
  { id: 'celebrating', label: 'Celebrating' },
  { id: 'dance', label: 'Dance' },
  { id: 'kuthu_dance', label: 'Kuthu Dance' },
  { id: 'laugh', label: 'Laugh' },
  { id: 'facepalm', label: 'Facepalm' },
  { id: 'shrug', label: 'Shrug' },
  { id: 'applause', label: 'Applause' },
  { id: 'fight_stance', label: 'Fight Stance' },
  { id: 'punch', label: 'Punch' },
  { id: 'kick', label: 'Kick' },
  { id: 'slap', label: 'Slap' },
  { id: 'dodge', label: 'Dodge' },
  { id: 'hit_recoil', label: 'Hit Recoil' },
  { id: 'fall_down', label: 'Fall Down' },
  { id: 'knockout', label: 'Knockout' },
  { id: 'jump', label: 'Jump' },
  { id: 'sneak', label: 'Sneak' },
  { id: 'sleep', label: 'Sleep' },
  { id: 'bow', label: 'Bow' },
  { id: 'cry', label: 'Cry' },
  { id: 'wave', label: 'Wave' },
  { id: 'call_phone', label: 'Call Phone' },
  { id: 'sip_tea', label: 'Sip Tea' },
  { id: 'type_work', label: 'Type Work' },
];

export const STICKMAN_EXPRESSIONS: Array<{ id: StickmanExpression; label: string }> = [
  { id: 'neutral', label: 'Neutral' },
  { id: 'happy', label: 'Happy' },
  { id: 'surprised', label: 'Surprised' },
  { id: 'focused', label: 'Focused' },
  { id: 'concerned', label: 'Concerned' },
  { id: 'angry', label: 'Angry' },
  { id: 'sad', label: 'Sad' },
  { id: 'laughing', label: 'Laughing' },
  { id: 'crying', label: 'Crying' },
  { id: 'terrified', label: 'Terrified' },
  { id: 'smirk', label: 'Smirk' },
  { id: 'confused', label: 'Confused' },
  { id: 'blush', label: 'Blush' },
  { id: 'sleepy', label: 'Sleepy' },
  { id: 'proud', label: 'Proud' },
  { id: 'evil', label: 'Evil' },
  { id: 'dizzy', label: 'Dizzy' },
];

export const SCENE_PROPS: Array<{ id: SceneProp; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'lightbulb', label: 'Lightbulb' },
  { id: 'chart', label: 'Growth Chart' },
  { id: 'coin-stack', label: 'Coin Stack' },
  { id: 'clock', label: 'Clock' },
  { id: 'laptop', label: 'Laptop' },
  { id: 'book', label: 'Book' },
  { id: 'rocket', label: 'Rocket' },
  { id: 'speech-bubble', label: 'Speech Bubble' },
  { id: 'gear', label: 'Gear' },
];

export const CAMERA_MOVES: Array<{ id: CameraMove; label: string }> = [
  { id: 'static', label: 'Static' },
  { id: 'zoom-in', label: 'Zoom In' },
  { id: 'zoom-out', label: 'Zoom Out' },
  { id: 'pan-left', label: 'Pan Left' },
  { id: 'pan-right', label: 'Pan Right' },
  { id: 'shake', label: 'Micro Shake' },
];

export const SCENE_TRANSITIONS: Array<{ id: SceneTransition; label: string }> = [
  { id: 'fade', label: 'Crossfade' },
  { id: 'slide-left', label: 'Slide Left' },
  { id: 'slide-up', label: 'Slide Up' },
  { id: 'ink-wipe', label: 'Ink Wipe' },
  { id: 'cut', label: 'Hard Cut' },
];

export const CAPTION_BACKDROP_STYLES: Array<{
  id: 'dark-pill' | 'gradient-scrim' | 'ink-outline';
  label: string;
  description: string;
}> = [
  { id: 'dark-pill', label: 'Dark Pill', description: 'Rounded dark backdrop with soft shadow' },
  { id: 'gradient-scrim', label: 'Gradient Scrim', description: 'Smooth edge-to-edge top/bottom scrim' },
  { id: 'ink-outline', label: 'Ink Outline', description: 'Bold dark outline for zero-box styling' },
];

export const DEFAULT_CAPTION_CONFIG: CaptionConfig = {
  position: 'bottom',
  backdropStyle: 'dark-pill',
  sizeScale: 1,
  textColor: '',
  highlightColor: '#E5A00D',
  bgOpacity: 0.72,
};

export const DEFAULT_CHARACTER_SHEET =
  'black ink stickman with round beige head, flat cap, red scarf, leather messenger bag';

export const DEFAULT_ART_STYLE_LOCK =
  'Studio Ghibli-inspired hand-painted 2D anime background, warm sunlight, cinematic lighting, smooth 2D animation';

export const CAMERA_SHOTS: string[] = [
  'wide shot',
  'medium shot',
  'close-up',
  'tracking shot',
  'over-the-shoulder',
  'low angle',
];

export const CHARACTER_COLORS: string[] = [
  '#F5F7FA',
  '#E5A00D',
  '#38BDF8',
  '#34D399',
  '#FB7185',
  '#A78BFA',
];

export function resolveSceneCharacters(scene: Scene): SceneCharacter[] {
  if (scene.characters && scene.characters.length > 0) {
    return scene.characters;
  }
  if (scene.layout === 'duo') {
    const speaker = scene.activeSpeaker || 'left';
    return [
      {
        id: 'char-a',
        name: 'Speaker A',
        positionX: 0.27,
        facing: 'right',
        pose: scene.pose,
        expression: scene.expression,
        color: '',
        isSpeaking: speaker === 'left' || speaker === 'both',
      },
      {
        id: 'char-b',
        name: 'Speaker B',
        positionX: 0.73,
        facing: 'left',
        pose: scene.secondPose || 'thinking',
        expression: scene.secondExpression || 'neutral',
        color: '#E5A00D',
        isSpeaking: speaker === 'right' || speaker === 'both',
        voice: scene.secondVoice,
      },
    ];
  }
  return [];
}

export function createEvenlySpacedCharacters(count: number): SceneCharacter[] {
  const names = ['Alex', 'Maya', 'Sam', 'Kai'];
  const poses: StickmanPose[] = ['explaining', 'thinking', 'pointing', 'happy'];
  const exprs: StickmanExpression[] = ['happy', 'focused', 'surprised', 'neutral'];
  const safeCount = Math.max(2, Math.min(4, count));
  const step = 0.68 / Math.max(1, safeCount - 1);
  return Array.from({ length: safeCount }, (_, i) => ({
    id: `char-${Date.now()}-${i + 1}`,
    name: names[i] || `Char ${i + 1}`,
    positionX: Number((0.16 + i * step).toFixed(2)),
    facing: i < safeCount / 2 ? 'right' : 'left',
    pose: poses[i % poses.length],
    expression: exprs[i % exprs.length],
    color: i === 0 ? '' : CHARACTER_COLORS[i % CHARACTER_COLORS.length],
    isSpeaking: i === 0,
  }));
}

export function composeSceneVisualPrompt(project: Project, scene: Scene): string {
  const charSheet = (project.characterSheet || DEFAULT_CHARACTER_SHEET).trim();
  const artStyle = (project.artStyleLock || DEFAULT_ART_STYLE_LOCK).trim();
  const shot = (scene.cameraShot || 'medium shot').trim();
  const coreAction = (scene.visualPrompt || scene.narration || scene.headlineOverlay || '').trim();
  const parts = [
    `${shot}.`,
    coreAction,
    charSheet ? `Character: ${charSheet}.` : '',
    artStyle ? `Style: ${artStyle}.` : '',
  ].filter(Boolean);
  return parts.join(' ');
}

export interface NicheTemplate {
  id: string;
  niche: string;
  title: string;
  topic: string;
  style: VisualStyle;
  scenes: Array<Omit<Scene, 'id' | 'wordTimings'>>;
}

export const NICHE_TEMPLATES: NicheTemplate[] = [
  {
    id: 'finance-compound',
    niche: 'Finance',
    title: 'How Compound Interest Works',
    topic: 'Explain how compound interest rewards starting early in 30 seconds',
    style: 'stickman-bw',
    scenes: [
      {
        narration: 'Ever wondered why starting early beats investing twice as much later?',
        headlineOverlay: 'The Time Advantage',
        durationSec: 5.5,
        pose: 'thinking',
        expression: 'focused',
        prop: 'clock',
        camera: 'zoom-in',
        transition: 'cut',
        sfxCue: 'whoosh',
      },
      {
        narration: 'Compound interest means your returns begin earning their very own returns.',
        headlineOverlay: 'Returns on Returns',
        durationSec: 6.0,
        pose: 'pointing',
        expression: 'happy',
        prop: 'coin-stack',
        camera: 'pan-right',
        transition: 'slide-left',
        sfxCue: 'pop',
      },
      {
        narration: 'At first the curve looks flat, almost boring enough to make you quit.',
        headlineOverlay: 'The Quiet Phase',
        durationSec: 6.0,
        pose: 'explaining',
        expression: 'concerned',
        prop: 'chart',
        camera: 'static',
        transition: 'fade',
        sfxCue: 'typing',
      },
      {
        narration: 'Then suddenly the slope bends upward, and patience turns small habits into momentum.',
        headlineOverlay: 'Momentum Takes Over',
        durationSec: 6.5,
        pose: 'shocked',
        expression: 'surprised',
        prop: 'rocket',
        camera: 'zoom-in',
        transition: 'ink-wipe',
        sfxCue: 'chime',
      },
      {
        narration: 'Start small, stay consistent, and let math carry the heavy load.',
        headlineOverlay: 'Start Today',
        durationSec: 6.0,
        pose: 'celebrating',
        expression: 'happy',
        prop: 'lightbulb',
        camera: 'zoom-out',
        transition: 'fade',
        sfxCue: 'chime',
      },
    ],
  },
  {
    id: 'tech-neural-nets',
    niche: 'Tech',
    title: 'How Neural Networks Learn',
    topic: 'Explain how a neural network learns from mistakes in plain language',
    style: 'retro-crt',
    scenes: [
      {
        narration: 'A neural network does not memorize rules. It learns by guessing and failing.',
        headlineOverlay: 'Guess and Learn',
        durationSec: 5.5,
        pose: 'explaining',
        expression: 'focused',
        prop: 'laptop',
        camera: 'zoom-in',
        transition: 'cut',
        sfxCue: 'typing',
      },
      {
        narration: 'First it makes a prediction, compares it to the answer, and measures the error.',
        headlineOverlay: 'Measure the Gap',
        durationSec: 6.0,
        pose: 'thinking',
        expression: 'neutral',
        prop: 'gear',
        camera: 'pan-right',
        transition: 'slide-left',
        sfxCue: 'pop',
      },
      {
        narration: 'Then it nudges millions of tiny weights to make that mistake slightly smaller.',
        headlineOverlay: 'Adjust the Weights',
        durationSec: 6.5,
        pose: 'pointing',
        expression: 'focused',
        prop: 'chart',
        camera: 'static',
        transition: 'ink-wipe',
        sfxCue: 'whoosh',
      },
      {
        narration: 'Repeat that loop a million times, and noisy static turns into real skill.',
        headlineOverlay: 'Pattern Emerges',
        durationSec: 6.0,
        pose: 'celebrating',
        expression: 'happy',
        prop: 'lightbulb',
        camera: 'zoom-out',
        transition: 'fade',
        sfxCue: 'chime',
      },
    ],
  },
  {
    id: 'history-roman-roads',
    niche: 'History',
    title: 'Why Rome Built Straight Roads',
    topic: 'Why Roman engineers built straight paved roads across an entire empire',
    style: 'whiteboard',
    scenes: [
      {
        narration: 'Ancient Rome connected three continents with over fifty thousand miles of stone road.',
        headlineOverlay: 'Empire of Stone',
        durationSec: 6.0,
        pose: 'pointing',
        expression: 'focused',
        prop: 'book',
        camera: 'zoom-in',
        transition: 'cut',
        sfxCue: 'whoosh',
      },
      {
        narration: 'Instead of curving around hills, surveyors used wooden tools to sight straight lines.',
        headlineOverlay: 'Direct Lines',
        durationSec: 6.0,
        pose: 'thinking',
        expression: 'focused',
        prop: 'gear',
        camera: 'pan-left',
        transition: 'ink-wipe',
        sfxCue: 'typing',
      },
      {
        narration: 'Legions moved twice as fast, messages crossed empires in days, and trade exploded.',
        headlineOverlay: 'Speed Equals Power',
        durationSec: 6.5,
        pose: 'running',
        expression: 'happy',
        prop: 'rocket',
        camera: 'pan-right',
        transition: 'slide-up',
        sfxCue: 'pop',
      },
      {
        narration: 'Build the foundation right once, and it still carries weight two thousand years later.',
        headlineOverlay: 'Built to Last',
        durationSec: 6.0,
        pose: 'happy',
        expression: 'happy',
        prop: 'clock',
        camera: 'zoom-out',
        transition: 'fade',
        sfxCue: 'chime',
      },
    ],
  },
  {
    id: 'productivity-two-min',
    niche: 'Productivity',
    title: 'The Two-Minute Rule',
    topic: 'How starting a habit for just two minutes breaks procrastination',
    style: 'whiteboard',
    scenes: [
      {
        narration: 'Procrastination is rarely about laziness. It is usually about friction at the start.',
        headlineOverlay: 'Startup Friction',
        durationSec: 5.5,
        pose: 'thinking',
        expression: 'concerned',
        prop: 'clock',
        camera: 'static',
        transition: 'cut',
        sfxCue: 'pop',
      },
      {
        narration: 'Shrink any daunting habit until the first step takes less than two minutes.',
        headlineOverlay: 'Shrink the Step',
        durationSec: 5.5,
        pose: 'explaining',
        expression: 'focused',
        prop: 'lightbulb',
        camera: 'zoom-in',
        transition: 'ink-wipe',
        sfxCue: 'whoosh',
      },
      {
        narration: 'Do not write a whole chapter. Just open the doc and type one messy line.',
        headlineOverlay: 'One Messy Line',
        durationSec: 6.0,
        pose: 'pointing',
        expression: 'happy',
        prop: 'laptop',
        camera: 'pan-right',
        transition: 'slide-left',
        sfxCue: 'typing',
      },
      {
        narration: 'Once you are in motion, staying consistent feels effortless compared to starting.',
        headlineOverlay: 'Motion Wins',
        durationSec: 5.5,
        pose: 'celebrating',
        expression: 'happy',
        prop: 'rocket',
        camera: 'zoom-out',
        transition: 'fade',
        sfxCue: 'chime',
      },
    ],
  },
  {
    id: 'group-coffee-skit',
    niche: 'Group Skit',
    title: 'Startup Coffee Debate',
    topic: 'A lively three-stickman group comedy skit debating a wild app idea',
    style: 'stickman-bw',
    scenes: [
      {
        narration: 'Okay team, hear me out: an alarm clock that texts your boss if you hit snooze.',
        headlineOverlay: 'The Bold Pitch',
        durationSec: 5.0,
        pose: 'explaining',
        expression: 'happy',
        layout: 'group',
        prop: 'lightbulb',
        camera: 'static',
        cameraShot: 'wide shot',
        visualPrompt: 'Three stickman friends huddled at a sunlit rooftop cafe table gesturing excitedly over coffee cups.',
        sfxPrompt: 'cafe chatter ambience, porcelain cup clink, light breeze',
        transition: 'cut',
        sfxCue: 'pop',
        characters: [
          { id: 'c1', name: 'Alex', positionX: 0.2, facing: 'right', pose: 'explaining', expression: 'happy', color: '#F5F7FA', isSpeaking: true },
          { id: 'c2', name: 'Maya', positionX: 0.5, facing: 'left', pose: 'thinking', expression: 'concerned', color: '#E5A00D', isSpeaking: false },
          { id: 'c3', name: 'Sam', positionX: 0.8, facing: 'left', pose: 'idle', expression: 'neutral', color: '#38BDF8', isSpeaking: false },
        ],
      },
      {
        narration: 'That sounds less like productivity and more like a fast track to unemployment.',
        headlineOverlay: 'Reality Check',
        durationSec: 5.0,
        pose: 'thinking',
        expression: 'concerned',
        layout: 'group',
        prop: 'clock',
        camera: 'zoom-in',
        cameraShot: 'medium shot',
        visualPrompt: 'The skeptic stickman raises an eyebrow pointing toward a ticking alarm clock while the others react.',
        sfxPrompt: 'alarm tick, muffled laugh, paper whoosh',
        transition: 'slide-left',
        sfxCue: 'whoosh',
        characters: [
          { id: 'c1', name: 'Alex', positionX: 0.2, facing: 'right', pose: 'idle', expression: 'surprised', color: '#F5F7FA', isSpeaking: false },
          { id: 'c2', name: 'Maya', positionX: 0.5, facing: 'right', pose: 'pointing', expression: 'concerned', color: '#E5A00D', isSpeaking: true },
          { id: 'c3', name: 'Sam', positionX: 0.8, facing: 'left', pose: 'shocked', expression: 'surprised', color: '#38BDF8', isSpeaking: false },
        ],
      },
      {
        narration: 'Wait, add a pro plan that blocks the text for five dollars and we are millionaires!',
        headlineOverlay: 'Instant Pivot',
        durationSec: 5.0,
        pose: 'celebrating',
        expression: 'happy',
        layout: 'group',
        prop: 'coin-stack',
        camera: 'zoom-out',
        cameraShot: 'tracking shot',
        visualPrompt: 'All three stickmen cheer as golden coins bounce playfully across the wooden table in warm sunset light.',
        sfxPrompt: 'coin chime, cheerful laughter, wind chimes',
        transition: 'ink-wipe',
        sfxCue: 'chime',
        characters: [
          { id: 'c1', name: 'Alex', positionX: 0.2, facing: 'right', pose: 'celebrating', expression: 'happy', color: '#F5F7FA', isSpeaking: false },
          { id: 'c2', name: 'Maya', positionX: 0.5, facing: 'left', pose: 'happy', expression: 'surprised', color: '#E5A00D', isSpeaking: false },
          { id: 'c3', name: 'Sam', positionX: 0.8, facing: 'left', pose: 'celebrating', expression: 'happy', color: '#38BDF8', isSpeaking: true },
        ],
      },
    ],
  },
];

export const BUILTIN_SFX_CUES: Array<{ id: string; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'whoosh', label: 'Whoosh (Built-in)' },
  { id: 'pop', label: 'Pop (Built-in)' },
  { id: 'chime', label: 'Chime (Built-in)' },
  { id: 'typing', label: 'Typing (Built-in)' },
];

export const EDGE_TTS_VOICES: Array<{ id: string; label: string; locale: string }> = [
  { id: 'en-US-AndrewNeural', label: 'Andrew (Warm Male)', locale: 'en-US' },
  { id: 'en-US-AvaNeural', label: 'Ava (Clear Female)', locale: 'en-US' },
  { id: 'en-US-ChristopherNeural', label: 'Christopher (Narrator)', locale: 'en-US' },
  { id: 'en-US-JennyNeural', label: 'Jenny (Friendly Female)', locale: 'en-US' },
  { id: 'en-US-GuyNeural', label: 'Guy (Casual Male)', locale: 'en-US' },
  { id: 'en-GB-RyanNeural', label: 'Ryan (British Male)', locale: 'en-GB' },
  { id: 'en-GB-SoniaNeural', label: 'Sonia (British Female)', locale: 'en-GB' },
  { id: 'en-AU-WilliamNeural', label: 'William (Australian)', locale: 'en-AU' },
  { id: 'en-IN-PrabhatNeural', label: 'Prabhat (Indian Male)', locale: 'en-IN' },
  { id: 'en-IN-NeerjaNeural', label: 'Neerja (Indian Female)', locale: 'en-IN' },
  { id: 'ta-IN-ValluvarNeural', label: 'Valluvar (Tamil Male)', locale: 'ta-IN' },
  { id: 'ta-IN-PallaviNeural', label: 'Pallavi (Tamil Female)', locale: 'ta-IN' },
];

export const SPEECH_RATES = ['-20%', '-10%', '+0%', '+10%', '+20%', '+30%'];

export const VOICE_LOCALE_FILTERS: Array<{ id: string; label: string }> = [
  { id: 'en', label: 'English' },
  { id: 'ta', label: 'Tamil' },
  { id: 'all', label: 'All Languages' },
  { id: 'es', label: 'Spanish' },
  { id: 'fr', label: 'French' },
  { id: 'de', label: 'German' },
  { id: 'it', label: 'Italian' },
  { id: 'pt', label: 'Portuguese' },
  { id: 'hi', label: 'Hindi' },
  { id: 'ja', label: 'Japanese' },
  { id: 'ko', label: 'Korean' },
  { id: 'zh', label: 'Chinese' },
  { id: 'ar', label: 'Arabic' },
  { id: 'ru', label: 'Russian' },
  { id: 'nl', label: 'Dutch' },
];

export const EXPORT_QUALITY_PRESETS: Array<{
  id: ExportQuality;
  label: string;
  detail: string;
  resolution16x9: string;
  crf: number;
  scale: number;
}> = [
  { id: 'draft', label: 'Draft', detail: '720p · fast', resolution16x9: '1280×720', crf: 26, scale: 2 / 3 },
  { id: 'standard', label: '1080p', detail: 'Balanced', resolution16x9: '1920×1080', crf: 21, scale: 1 },
  { id: 'high', label: 'Master', detail: '1080p · sharp', resolution16x9: '1920×1080', crf: 16, scale: 1 },
];

export function createScene(partial: Omit<Scene, 'wordTimings'> & { wordTimings?: Scene['wordTimings'] }): Scene {
  return {
    ...partial,
    wordTimings:
      partial.wordTimings && partial.wordTimings.length > 0
        ? partial.wordTimings
        : estimateWordTimings(partial.narration, partial.durationSec),
  };
}

export function buildProjectFromTemplate(template: NicheTemplate): Project {
  const stamp = Date.now();
  const scenes: Scene[] = template.scenes.map((sc, idx) =>
    createScene({
      ...sc,
      id: `scene-${stamp}-${idx + 1}`,
    }),
  );
  return {
    id: `proj-${template.id}`,
    title: template.title,
    topic: template.topic,
    rawScript: scenes.map((s) => s.narration).join('\n\n'),
    aspectRatio: '16:9',
    targetDurationSec: 30,
    renderMode: 'canvas',
    style: template.style,
    characterSheet: DEFAULT_CHARACTER_SHEET,
    artStyleLock: DEFAULT_ART_STYLE_LOCK,
    fps: 30,
    voice: 'en-US-AndrewNeural',
    speechRate: '+0%',
    speechPitch: '+0Hz',
    voiceLocaleFilter: 'en',
    exportQuality: 'standard',
    captionsEnabled: true,
    captionStyle: 'word-highlight',
    captionConfig: { ...DEFAULT_CAPTION_CONFIG },
    bgmTrack: null,
    bgmVolume: 0.22,
    autoDucking: true,
    scenes,
  };
}

export function createDefaultProject(): Project {
  return buildProjectFromTemplate(NICHE_TEMPLATES[0]);
}

export function splitScriptToScenes(script: string, targetDurationSec: number): Scene[] {
  const cleaned = script.trim();
  if (!cleaned) return [];

  // Split by blank lines first; if only one block, split by sentence boundaries
  let chunks = cleaned
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  if (chunks.length <= 1) {
    chunks = (cleaned.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [cleaned])
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
  }

  // Group overly short consecutive sentences if there are too many chunks
  const maxScenes = targetDurationSec <= 30 ? 6 : targetDurationSec <= 60 ? 10 : 18;
  while (chunks.length > maxScenes) {
    const merged: string[] = [];
    for (let i = 0; i < chunks.length; i += 2) {
      if (i + 1 < chunks.length) merged.push(`${chunks[i]} ${chunks[i + 1]}`);
      else merged.push(chunks[i]);
    }
    chunks = merged;
  }

  const wordCounts = chunks.map((c) => Math.max(3, c.split(/\s+/).length));
  const totalWords = wordCounts.reduce((a, b) => a + b, 0);

  const poses: StickmanPose[] = ['explaining', 'pointing', 'thinking', 'happy', 'shocked', 'celebrating'];
  const props: SceneProp[] = ['lightbulb', 'chart', 'clock', 'laptop', 'book', 'rocket', 'coin-stack', 'gear'];
  const cameras: CameraMove[] = ['zoom-in', 'pan-right', 'static', 'pan-left', 'zoom-out'];
  const transitions: SceneTransition[] = ['fade', 'slide-left', 'ink-wipe', 'slide-up'];
  const cues: string[] = ['whoosh', 'pop', 'typing', 'chime'];

  return chunks.map((narration, idx) => {
    const rawDur = (wordCounts[idx] / totalWords) * targetDurationSec;
    const durationSec = Number(Math.max(3, Math.min(12, rawDur)).toFixed(1));
    const words = narration.split(/\s+/);
    const headlineOverlay = words.slice(0, 4).join(' ').replace(/[.,!?;:]+$/, '');
    const pose = poses[idx % poses.length];
    return createScene({
      id: `scene-${Date.now()}-${idx + 1}`,
      narration,
      headlineOverlay,
      durationSec,
      pose,
      expression: pose === 'shocked' ? 'surprised' : pose === 'thinking' ? 'focused' : 'happy',
      prop: props[idx % props.length],
      camera: cameras[idx % cameras.length],
      transition: idx === 0 ? 'cut' : transitions[idx % transitions.length],
      sfxCue: idx === 0 ? 'whoosh' : cues[idx % cues.length],
    });
  });
}
