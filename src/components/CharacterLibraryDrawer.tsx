import { useRef, useState } from 'react';
import { Check, Copy, Plus, Trash2, Upload, X } from 'lucide-react';
import type { StickmanPose, VillageCharacter } from '../shared/types.ts';
import {
  RECOMMENDED_CHARACTER_VOICES,
  VILLAGE_REFERENCE_SHEET_URL,
} from '../shared/village.ts';
import { CHARACTER_COLORS, STICKMAN_POSES } from '../shared/presets.ts';
import { RigCharacter, getVillageRig } from '../characters/index.ts';
import { RigPreviewPanel } from './RigPreviewPanel.tsx';

interface CharacterLibraryDrawerProps {
  open: boolean;
  characters: VillageCharacter[];
  selectedCastIds: string[];
  onClose: () => void;
  onToggleCastId: (id: string) => void;
  onCreateCharacter: (payload: Partial<VillageCharacter>) => Promise<void>;
  onUpdateCharacter: (id: string, payload: Partial<VillageCharacter>) => Promise<void>;
  onDuplicateCharacter: (id: string) => Promise<void>;
  onDeleteCharacter: (id: string) => Promise<void>;
  onUploadReference: (id: string, file: File) => Promise<void>;
}

export function CharacterLibraryDrawer({
  open,
  characters,
  selectedCastIds,
  onClose,
  onToggleCastId,
  onCreateCharacter,
  onUpdateCharacter,
  onDuplicateCharacter,
  onDeleteCharacter,
  onUploadReference,
}: CharacterLibraryDrawerProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [bannerMode, setBannerMode] = useState<'rig' | 'lineup'>('rig');
  const [selectedRigId, setSelectedRigId] = useState<string>('messenger');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetIdRef = useRef<string | null>(null);

  const [draft, setDraft] = useState<Partial<VillageCharacter>>({
    name: '',
    role: 'Villager',
    description: '',
    props: '',
    voice: 'en-US-AndrewNeural',
    color: '#E5A00D',
    heightScale: 1,
    defaultPose: 'explaining',
  });

  if (!open) return null;

  const startEdit = (ch: VillageCharacter) => {
    setShowCreate(false);
    setEditingId(ch.id);
    setDraft({ ...ch });
    setError(null);
    setNotice(null);
  };

  const startCreate = () => {
    setEditingId(null);
    setShowCreate(true);
    setDraft({
      name: '',
      role: 'Custom Villager',
      description: 'black ink stickman with white pill torso, round beige head, ',
      props: '',
      voice: 'en-US-AndrewNeural',
      color: '#E5A00D',
      heightScale: 1,
      defaultPose: 'explaining',
    });
    setError(null);
    setNotice(null);
  };

  const handleSave = async () => {
    setError(null);
    setNotice(null);
    try {
      if (editingId) {
        setBusyId(editingId);
        await onUpdateCharacter(editingId, draft);
        setNotice(`Saved "${draft.name}".`);
        setEditingId(null);
      } else {
        setBusyId('new');
        await onCreateCharacter(draft);
        setNotice(`Added "${draft.name}" to /data/characters.json.`);
        setShowCreate(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleFileChange = async (file: File) => {
    const id = uploadTargetIdRef.current;
    if (!id) return;
    setError(null);
    setNotice(null);
    setBusyId(id);
    try {
      await onUploadReference(id, file);
      setNotice(`Uploaded reference image for ${id} to /assets/characters/.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setBusyId(null);
      uploadTargetIdRef.current = null;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/65" role="dialog" aria-modal="true" aria-label="Village Cast Character Library">
      <div className="w-full max-w-[780px] h-full bg-[#14171C] border-l border-[#262B34] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#262B34] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-base font-bold text-[#ECEFF4]">Village Cast · Character Library</h2>
            <p className="text-xs text-[#949DA9] mt-0.5 font-mono tabular-nums">
              {characters.length} characters in /data/characters.json · {selectedCastIds.length} active in story cast
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={startCreate}
              className="px-3 py-1.5 flex items-center gap-1.5 rounded-md bg-[#E5A00D] hover:bg-[#F2B632] text-[#0E1013] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              New Character
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close character library"
              className="p-1.5 rounded-md text-[#949DA9] hover:text-[#ECEFF4] hover:bg-[#1C2027] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto studio-scroll p-5 space-y-5">
          {/* Studio Banner Toggle: Live Pure-Code SVG Rig Studio vs Reference Lineup Sheet */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-md border border-[#262B34] bg-[#0E1013] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setBannerMode('rig')}
                  className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                    bannerMode === 'rig' ? 'bg-[#E5A00D] text-[#0E1013]' : 'text-[#949DA9] hover:text-[#ECEFF4]'
                  }`}
                >
                  SVG Rig Studio (Pure Code)
                </button>
                <button
                  type="button"
                  onClick={() => setBannerMode('lineup')}
                  className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                    bannerMode === 'lineup' ? 'bg-[#E5A00D] text-[#0E1013]' : 'text-[#949DA9] hover:text-[#ECEFF4]'
                  }`}
                >
                  Reference Lineup PNG
                </button>
              </div>
              <span className="text-[11px] font-mono text-[#68707D]">
                10 articulated rigs · baseline y=320
              </span>
            </div>

            {bannerMode === 'rig' ? (
              <RigPreviewPanel
                selectedRigId={selectedRigId}
                onSelectRig={(id) => setSelectedRigId(id)}
              />
            ) : (
              <div className="rounded-md overflow-hidden border border-[#262B34] bg-[#0E1013]">
                <img
                  src={VILLAGE_REFERENCE_SHEET_URL}
                  alt="Village Cast 10 Mediterranean coastal village stickman characters"
                  className="w-full h-44 object-cover object-bottom"
                />
                <div className="px-3 py-2 flex items-center justify-between text-[11px] text-[#949DA9] border-t border-[#262B34]">
                  <span>Master style lock sheet: Ghibli-inspired coastal Mediterranean stickman village</span>
                  <span className="font-mono text-[#68707D]">10 built-in</span>
                </div>
              </div>
            )}
          </div>

          {notice && (
            <p className="text-xs text-[#22C55E] bg-[#22C55E]/10 border border-[#22C55E]/25 rounded-md px-3 py-2">
              {notice}
            </p>
          )}
          {error && (
            <p className="text-xs text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/25 rounded-md px-3 py-2">
              {error}
            </p>
          )}

          {/* Create / Edit Form */}
          {(showCreate || editingId) && (
            <div className="p-4 bg-[#0E1013] border border-[#E5A00D]/50 rounded-md space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#ECEFF4]">
                  {editingId ? `Edit ${draft.name}` : 'Create Custom Character'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setShowCreate(false);
                  }}
                  className="text-xs text-[#949DA9] hover:text-[#ECEFF4] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={draft.name || ''}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="Character name (e.g. The Lighthouse Keeper)"
                  className="px-2.5 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
                />
                <input
                  type="text"
                  value={draft.role || ''}
                  onChange={(e) => setDraft({ ...draft, role: e.target.value })}
                  placeholder="Role (e.g. Night Watchman)"
                  className="px-2.5 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
                />
              </div>
              <textarea
                rows={2}
                value={draft.description || ''}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                placeholder="Locked visual description (outfit, hat, scarf, prop)..."
                className="w-full px-2.5 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D] resize-none"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={draft.voice || 'en-US-AndrewNeural'}
                  onChange={(e) => setDraft({ ...draft, voice: e.target.value })}
                  className="px-2 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded text-[#ECEFF4]"
                >
                  {RECOMMENDED_CHARACTER_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
                <select
                  value={draft.defaultPose || 'explaining'}
                  onChange={(e) => setDraft({ ...draft, defaultPose: e.target.value as StickmanPose })}
                  className="px-2 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded text-[#ECEFF4]"
                >
                  {STICKMAN_POSES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0.65}
                  max={1.2}
                  step={0.05}
                  value={draft.heightScale ?? 1}
                  onChange={(e) => setDraft({ ...draft, heightScale: Number(e.target.value) })}
                  className="px-2.5 py-1.5 text-xs font-mono bg-[#14171C] border border-[#262B34] rounded text-[#ECEFF4]"
                  title="Character height scale (e.g. 0.78 for kid)"
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  {CHARACTER_COLORS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => setDraft({ ...draft, color: col })}
                      className={`w-4 h-4 rounded-full border cursor-pointer ${
                        draft.color === col ? 'border-white scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: col }}
                      aria-label={`Select color ${col}`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={busyId !== null}
                  className="px-3.5 py-1.5 rounded bg-[#E5A00D] hover:bg-[#F2B632] text-[#0E1013] text-xs font-semibold cursor-pointer"
                >
                  {busyId ? 'Saving...' : 'Save Character'}
                </button>
              </div>
            </div>
          )}

          {/* Character Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {characters.map((ch) => {
              const inCast = selectedCastIds.includes(ch.id);
              return (
                <div
                  key={ch.id}
                  className={`p-3 rounded-md border flex gap-3 transition-colors ${
                    inCast
                      ? 'bg-[#1C2027] border-[#E5A00D]/70'
                      : 'bg-[#0E1013] border-[#262B34]'
                  }`}
                >
                  {/* Articulated Inline SVG Rig (or uploaded custom reference portrait) */}
                  <button
                    type="button"
                    onClick={() => {
                      if (getVillageRig(ch.id)) {
                        setSelectedRigId(ch.id);
                        setBannerMode('rig');
                      }
                    }}
                    className="w-20 h-28 rounded overflow-hidden border border-[#262B34] bg-gradient-to-b from-[#BFDDE8] via-[#EFE7D5] to-[#DDD0B6] shrink-0 relative cursor-pointer"
                    title={getVillageRig(ch.id) ? `Inspect ${ch.name} in SVG Rig Studio` : ch.name}
                  >
                    {(() => {
                      const rig = getVillageRig(ch.id);
                      if (rig) {
                        return (
                          <RigCharacter
                            rig={rig}
                            instanceId={`card_${ch.id}`}
                            timeSec={0}
                            mode="action"
                            showShadow
                            className="w-full h-full p-0.5"
                          />
                        );
                      }
                      if (ch.referenceImageUrl) {
                        return (
                          <img
                            src={ch.referenceImageUrl}
                            alt={ch.name}
                            className="w-full h-full object-cover"
                          />
                        );
                      }
                      return (
                        <div className="w-full h-full flex items-center justify-center text-[10px] text-[#4a433d] text-center p-1">
                          No ref PNG
                        </div>
                      );
                    })()}
                  </button>

                  {/* Details & Actions */}
                  <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#ECEFF4] truncate">
                            <span className="font-mono text-[#68707D] mr-1">{ch.number}.</span>
                            {ch.name}
                          </p>
                          <p className="text-[11px] text-[#949DA9] truncate">{ch.role}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onToggleCastId(ch.id)}
                          className={`px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1 border cursor-pointer shrink-0 whitespace-nowrap ${
                            inCast
                              ? 'bg-[#E5A00D] text-[#0E1013] border-[#E5A00D]'
                              : 'bg-[#14171C] text-[#949DA9] border-[#262B34] hover:text-[#ECEFF4]'
                          }`}
                        >
                          {inCast && <Check className="w-3 h-3" />}
                          {inCast ? 'In Cast' : 'Cast'}
                        </button>
                      </div>
                      <p className="text-[11px] text-[#68707D] leading-snug mt-1.5 line-clamp-2">
                        {ch.description}
                      </p>
                      <p className="text-[10px] font-mono text-[#949DA9] mt-1 truncate">
                        Voice: {ch.voice}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#262B34]/70">
                      <button
                        type="button"
                        onClick={() => {
                          uploadTargetIdRef.current = ch.id;
                          uploadInputRef.current?.click();
                        }}
                        disabled={busyId === ch.id}
                        className="px-2 py-1 flex items-center gap-1 text-[10px] font-medium bg-[#14171C] hover:bg-[#262B34] text-[#ECEFF4] border border-[#262B34] rounded cursor-pointer"
                      >
                        <Upload className="w-3 h-3" />
                        Upload Ref
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(ch)}
                        className="px-2 py-1 text-[10px] font-medium bg-[#14171C] hover:bg-[#262B34] text-[#949DA9] hover:text-[#ECEFF4] border border-[#262B34] rounded cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setBusyId(ch.id);
                          try {
                            await onDuplicateCharacter(ch.id);
                            setNotice(`Duplicated ${ch.name}.`);
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Duplicate failed.');
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        aria-label={`Duplicate ${ch.name}`}
                        className="p-1 bg-[#14171C] hover:bg-[#262B34] text-[#949DA9] hover:text-[#ECEFF4] border border-[#262B34] rounded cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      {!ch.isBuiltin && (
                        <button
                          type="button"
                          onClick={async () => {
                            setBusyId(ch.id);
                            try {
                              await onDeleteCharacter(ch.id);
                              setNotice(`Removed ${ch.name}.`);
                            } catch (err) {
                              setError(err instanceof Error ? err.message : 'Delete failed.');
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          aria-label={`Delete ${ch.name}`}
                          className="p-1 bg-[#14171C] hover:bg-[#262B34] text-[#949DA9] hover:text-[#EF4444] border border-[#262B34] rounded cursor-pointer ml-auto"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <input
          ref={uploadInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFileChange(f);
            e.target.value = '';
          }}
        />
      </div>
    </div>
  );
}
