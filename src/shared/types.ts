export type AspectRatio = '16:9' | '9:16';

export type VisualStyle = 'whiteboard' | 'stickman-bw' | 'retro-crt';

export type StickmanPose =
  | 'idle'
  | 'walking'
  | 'sitting'
  | 'happy'
  | 'sad'
  | 'angry'
  | 'thinking'
  | 'shocked'
  | 'pointing'
  | 'running'
  | 'explaining'
  | 'celebrating'
  // Energy & Comedy
  | 'dance'
  | 'kuthu_dance'
  | 'laugh'
  | 'facepalm'
  | 'shrug'
  | 'applause'
  // Action & Fight
  | 'fight_stance'
  | 'punch'
  | 'kick'
  | 'slap'
  | 'dodge'
  | 'hit_recoil'
  | 'fall_down'
  | 'knockout'
  // Daily / Story
  | 'jump'
  | 'sneak'
  | 'sleep'
  | 'bow'
  | 'cry'
  | 'wave'
  | 'call_phone'
  | 'sip_tea'
  | 'type_work';

export type StickmanExpression =
  | 'neutral'
  | 'happy'
  | 'surprised'
  | 'focused'
  | 'concerned'
  | 'angry'
  | 'sad'
  | 'laughing'
  | 'crying'
  | 'terrified'
  | 'smirk'
  | 'confused'
  | 'blush'
  | 'sleepy'
  | 'proud'
  | 'evil'
  | 'dizzy';

export type ComicVfxId =
  | 'anger_vein'
  | 'sweat_drop'
  | 'tears'
  | 'hearts'
  | 'spark'
  | 'impact_star'
  | 'speed_lines'
  | 'dust_puff'
  | 'music_notes'
  | 'zzz'
  | 'question_marks'
  | 'stars_orbit';

export type SceneProp =
  | 'none'
  | 'lightbulb'
  | 'chart'
  | 'laptop'
  | 'clock'
  | 'book'
  | 'rocket'
  | 'speech-bubble'
  | 'gear'
  | 'coin-stack';

export type CameraMove =
  | 'static'
  | 'zoom-in'
  | 'zoom-out'
  | 'pan-left'
  | 'pan-right'
  | 'shake';

export type BuiltinSfxCue = 'none' | 'whoosh' | 'pop' | 'chime' | 'typing';

export type SceneTransition = 'cut' | 'fade' | 'slide-left' | 'slide-up' | 'ink-wipe';

export type CaptionStyle = 'word-highlight' | 'phrase';

export type CaptionPosition = 'top' | 'center' | 'bottom';

export type CaptionBackdropStyle = 'dark-pill' | 'gradient-scrim' | 'ink-outline';

export interface CaptionConfig {
  position: CaptionPosition;
  backdropStyle?: CaptionBackdropStyle;
  sizeScale: number; // 0.75 .. 1.4
  textColor: string; // hex or empty to use style default
  highlightColor: string; // hex
  bgOpacity: number; // 0 .. 1
}

export type SceneLayout = 'single' | 'duo' | 'group';

export type ActiveSpeaker = 'left' | 'right' | 'both';

export type RenderMode = 'canvas' | 'ai-video';

export type VideoProviderId = 'mock' | 'veo' | 'fal' | 'replicate' | 'kling';

export type ExportQuality = 'draft' | 'standard' | 'high';

export type LlmProvider = 'ollama' | 'gemini' | 'auto';

export interface SceneCharacter {
  id: string;
  name: string;
  positionX: number; // 0.14 .. 0.86 normalized horizontal position
  facing: 'left' | 'right';
  pose: StickmanPose;
  expression: StickmanExpression;
  color: string; // hex stroke color or empty for style default
  isSpeaking: boolean;
  voice?: string;
}

export type VillageSettingId =
  | 'coastal_alley'
  | 'fountain_square'
  | 'seaside_cliff_road'
  | 'harbour'
  | 'cottage_gate'
  | 'sunset_cliff';

export type VillageCameraShot =
  | 'wide_establishing'
  | 'medium_tracking'
  | 'closeup_prop'
  | 'sunset_pan';

export interface VillageCharacter {
  id: string;
  number: string;
  name: string;
  role: string;
  description: string;
  props: string;
  voice: string;
  voiceLabel?: string;
  color: string;
  heightScale: number;
  defaultPose: StickmanPose;
  referenceImageFilename?: string;
  referenceImageUrl?: string;
  isBuiltin?: boolean;
}

export interface WordTiming {
  word: string;
  startSec: number;
  endSec: number;
}

export interface Scene {
  id: string;
  narration: string;
  headlineOverlay: string;
  durationSec: number;
  pose: StickmanPose;
  expression: StickmanExpression;
  vfx?: ComicVfxId[];
  layout?: SceneLayout;
  secondPose?: StickmanPose;
  secondExpression?: StickmanExpression;
  activeSpeaker?: ActiveSpeaker;
  secondVoice?: string;
  characters?: SceneCharacter[];
  prop: SceneProp;
  camera: CameraMove;
  transition?: SceneTransition;
  sfxCue: string; // BuiltinSfxCue or "sfx:<filename>"
  // AI Video (Cinematic Anime-Stickman) storyboard & generated clip fields
  castIds?: string[]; // Village Cast character IDs in this scene
  speakerId?: string; // character ID or 'narrator'
  setting?: VillageSettingId;
  customBackground?: string; // optional filename inside /assets/backgrounds
  villageCamera?: VillageCameraShot;
  cameraShot?: string;
  visualPrompt?: string;
  sfxPrompt?: string;
  clipUrl?: string;
  clipFilename?: string;
  clipProvider?: VideoProviderId;
  clipStatus?: 'idle' | 'generating' | 'ready' | 'error';
  clipError?: string;
  audioUrl?: string;
  audioFilename?: string;
  wordTimings: WordTiming[];
}

export interface Project {
  id: string;
  title: string;
  topic: string;
  rawScript: string;
  aspectRatio: AspectRatio;
  targetDurationSec: 30 | 60 | 180;
  renderMode?: RenderMode;
  style: VisualStyle;
  ollamaModel?: string;
  selectedCastIds?: string[]; // Active Village Cast character IDs for the story
  characterSheet?: string;
  artStyleLock?: string;
  fps: number;
  voice: string;
  speechRate: string; // e.g. "+0%", "+10%", "-10%"
  speechPitch?: string; // e.g. "-10Hz", "+0Hz", "+15Hz"
  voiceLocaleFilter?: string; // e.g. "en", "all", "es", "fr", ...
  exportQuality?: ExportQuality;
  captionsEnabled: boolean;
  captionStyle: CaptionStyle;
  captionConfig?: CaptionConfig;
  bgmTrack: string | null; // filename inside /assets/bgm
  bgmVolume: number; // 0..1
  autoDucking: boolean;
  allowSilent?: boolean;
  scenes: Scene[];
}

export interface DoctorCheck {
  id:
    | 'node'
    | 'python'
    | 'edge-tts'
    | 'ffmpeg'
    | 'ffprobe'
    | 'harfbuzz'
    | 'tamil-font'
    | 'llm'
    | 'ollama'
    | 'storage'
    | 'audio-assets';
  label: string;
  required: boolean;
  status: 'ready' | 'missing' | 'offline';
  version?: string;
  details: string;
  fixCommands: {
    macOS: string;
    linux: string;
    windows: string;
  };
}

export interface DoctorReport {
  checkedAt: string;
  allRequiredReady: boolean;
  llmProvider: LlmProvider;
  ollamaBaseUrl: string;
  ollamaModel: string;
  ollamaModels: string[];
  checks: DoctorCheck[];
}

export interface RenderJobStatus {
  id: string;
  mode: 'preview20' | 'full';
  phase: 'uploading' | 'encoding' | 'done' | 'error' | 'cancelled';
  currentFrame: number;
  totalFrames: number;
  percent: number;
  message: string;
  outputUrl?: string;
  srtUrl?: string;
  vttUrl?: string;
  metaUrl?: string;
  outputFilename?: string;
  outputPath?: string;
  srtPath?: string;
  vttPath?: string;
  metaPath?: string;
  durationSec?: number;
  width?: number;
  height?: number;
  resolution?: string;
  fps?: number;
  sizeBytes?: number;
  warnings?: string[];
  error?: string;
}

export interface OutputRecord {
  filename: string;
  title: string;
  mode: 'preview20' | 'full';
  style: VisualStyle;
  aspectRatio: AspectRatio;
  durationSec: number;
  fps: number;
  width?: number;
  height?: number;
  resolution?: string;
  sizeBytes: number;
  createdAt: string;
  videoUrl: string;
  srtUrl?: string;
  vttUrl?: string;
  metaUrl?: string;
  outputPath?: string;
  srtPath?: string;
  vttPath?: string;
  metaPath?: string;
  warnings?: string[];
}

export interface LocalAudioAsset {
  filename: string;
  sizeBytes: number;
  url: string;
}

export interface AssetsListing {
  bgm: LocalAudioAsset[];
  sfx: LocalAudioAsset[];
  backgrounds?: LocalAudioAsset[];
}
