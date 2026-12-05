import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Flow } from 'flow-sdk';
import {
  ImagePlus,
  Download,
  Sparkles,
  X,
  RefreshCw,
  ArrowLeftRight,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { useFlowState } from './hooks/useFlowState';

type PersistedMedia = {
  mediaId: string;
  mimeType: string;
  name: string;
};

type AppState = {
  sceneMedia: PersistedMedia | null;
  handleRefMedia: PersistedMedia | null;
  extraRefMedia: PersistedMedia | null;
  instructions: string;
  resultMediaId: string | null;
};

const DEFAULT_STATE: AppState = {
  sceneMedia: null,
  handleRefMedia: null,
  extraRefMedia: null,
  instructions: '',
  resultMediaId: null,
};

function isPersistedMedia(v: unknown): v is PersistedMedia {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.mediaId === 'string' &&
    typeof o.mimeType === 'string' &&
    typeof o.name === 'string'
  );
}

function isValidAppState(raw: unknown): raw is AppState {
  if (!raw || typeof raw !== 'object') return false;
  const o = raw as Record<string, unknown>;
  const validMediaOrNull = (val: unknown) => val === null || isPersistedMedia(val);
  return (
    validMediaOrNull(o.sceneMedia) &&
    validMediaOrNull(o.handleRefMedia) &&
    validMediaOrNull(o.extraRefMedia) &&
    typeof o.instructions === 'string' &&
    (o.resultMediaId === null || typeof o.resultMediaId === 'string')
  );
}

const SUPPORTED_RATIOS: Array<{ label: string; value: number }> = [
  { label: '1:1', value: 1 },
  { label: '4:3', value: 4 / 3 },
  { label: '3:4', value: 3 / 4 },
  { label: '16:9', value: 16 / 9 },
  { label: '9:16', value: 9 / 16 },
  { label: '3:2', value: 3 / 2 },
  { label: '2:3', value: 2 / 3 },
  { label: '5:4', value: 5 / 4 },
  { label: '4:5', value: 4 / 5 },
];

function pickClosestAspectRatio(width: number, height: number): string {
  if (!width || !height) return '1:1';
  const target = width / height;
  let best = SUPPORTED_RATIOS[0];
  let minDiff = Math.abs(target - best.value);
  for (const r of SUPPORTED_RATIOS) {
    const diff = Math.abs(target - r.value);
    if (diff < minDiff) {
      minDiff = diff;
      best = r;
    }
  }
  return best.label;
}

const EXT_MAP: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/heif': 'heif',
  'image/heic': 'heic',
};

function buildHandleReplacementPrompt(
  hasExtraRef: boolean,
  instructions: string,
): string {
  const trimmedInstructions = instructions.trim();

  const referenceDescription = hasExtraRef
    ? 'Image 1 is the furniture scene photo. Image 2 is the primary handle reference photo. Image 3 is the supplementary reference photo.'
    : 'Image 1 is the furniture scene photo. Image 2 is the target handle reference photo.';

  const userTask = trimmedInstructions
    ? `User instructions: "${trimmedInstructions}". Follow these instructions carefully (for example, if the user asks to change color only, keep the original handle shape in Image 1 unchanged and apply only the color and surface finish from the reference; if using Image 3 for color or shape, combine them as requested).`
    : 'Default task: Replace all existing handles/knobs in Image 1 with the exact shape, style, color, and material of the handle shown in Image 2.';

  return [
    'TASK: Realistic e-commerce furniture product photo editing — replace cabinet/drawer handles.',
    referenceDescription,
    userTask,
    '',
    'STRICT RULES (MUST FOLLOW):',
    '1. ONLY modify the handles/knobs themselves. Keep EVERYTHING else in Image 1 completely identical: cabinet doors, drawers, countertops, door gaps, towels, baskets, wallpaper, floors, wood grain, lighting, shadows, reflections, and overall framing/composition.',
    '2. If Image 1 has a pair or multiple handles (e.g., left/right cabinet doors or top/bottom drawers), replace ALL of them with the exact same handle shape and color, unless the user instructions explicitly specify otherwise.',
    '3. Photorealistic product photography style matching Image 1: same camera lens, perspective, depth of field, natural lighting, and material texture. Never make it look like an illustration or over-smoothed.',
    '4. Fit each new handle naturally to the exact position, scale, perspective, and mounting orientation of the original handle so it looks physically installed on that door or drawer.',
    '5. If the reference handle is cloud-shaped, strictly preserve its proportions: horizontally wide, relatively flat/low bottom edge, with 3 to 4 rounded bumps — do NOT make it tall, round, or high-bottomed.',
    '6. Do NOT add extra base plates, rosettes, screws, hardware, or background objects that are not present in Image 1 or the reference handle.',
    '7. Do NOT bring any trays, plates, tabletops, or other props from Image 2 or Image 3 into Image 1.',
  ].join('\n');
}

interface ImageDropSlotProps {
  label: string;
  required?: boolean;
  hint: string;
  media: PersistedMedia | null;
  previewUrl: string | null;
  onSelect: (media: PersistedMedia) => void;
  onClear: () => void;
  slotId: string;
}

function ImageDropSlot({
  label,
  required,
  hint,
  media,
  previewUrl,
  onSelect,
  onClear,
  slotId,
}: ImageDropSlotProps) {
  const dropRef = useRef<HTMLDivElement>(null);
  const [isHovered, setIsHovered] = useState(false);

  useEffect(() => {
    const unregister = Flow.media.registerDropTarget({
      element: dropRef,
      id: slotId,
      filter: 'image',
      onHoverChange: setIsHovered,
      onDrop: (dropped) => {
        onSelect({
          mediaId: dropped.mediaId,
          mimeType: dropped.mimeType,
          name: dropped.name,
        });
      },
    });
    return unregister;
  }, [slotId, onSelect]);

  const handleClick = async () => {
    try {
      const picked = await Flow.media.select({ filter: 'image' });
      if (picked) {
        onSelect({
          mediaId: picked.mediaId,
          mimeType: picked.mimeType,
          name: picked.name,
        });
      }
    } catch {
      // Ignore user cancel
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-stone-800">
          {label}
          {required && <span className="ml-1 text-[#c25e38]">*</span>}
        </span>
        {media && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1 text-[11px] text-stone-500 hover:text-stone-800 transition-colors"
          >
            <X className="w-3 h-3" />
            清除
          </button>
        )}
      </div>

      <div
        ref={dropRef}
        onClick={handleClick}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleClick();
          }
        }}
        className={`relative group cursor-pointer rounded-lg border transition-all overflow-hidden ${
          isHovered
            ? 'border-[#c25e38] bg-[#c25e38]/5 ring-2 ring-[#c25e38]/20'
            : media
              ? 'border-stone-200 bg-white hover:border-stone-300'
              : 'border-dashed border-stone-300 bg-stone-50/70 hover:border-[#c25e38]/60 hover:bg-stone-50'
        }`}
      >
        {media && previewUrl ? (
          <div className="flex items-center gap-3 p-2">
            <div className="w-14 h-14 shrink-0 rounded-md overflow-hidden bg-stone-100 border border-stone-200">
              <img
                src={previewUrl}
                alt={media.name}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-stone-800 truncate">
                {media.name}
              </p>
              <p className="text-[11px] text-stone-500 mt-0.5">
                点击或拖拽可替换图片
              </p>
            </div>
          </div>
        ) : media && !previewUrl ? (
          <div className="flex items-center gap-3 p-3 text-stone-500">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span className="text-xs">加载图片中...</span>
          </div>
        ) : (
          <div className="flex items-center gap-3 p-3">
            <div className="w-10 h-10 shrink-0 rounded-md bg-white border border-stone-200 flex items-center justify-center text-stone-400 group-hover:text-[#c25e38] transition-colors">
              <ImagePlus className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-stone-700">
                点击选择或拖入图片
              </p>
              <p className="text-[11px] text-stone-500 leading-snug mt-0.5">
                {hint}
              </p>
            </div>
          </div>
        )}

        {isHovered && (
          <div className="pointer-events-none absolute inset-0 bg-[#c25e38]/10 flex items-center justify-center">
            <span className="px-2.5 py-1 rounded-full bg-[#c25e38] text-white text-xs font-medium shadow-sm">
              松开以放入图片
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export function App() {
  const [appState, setAppState, hydrated] = useFlowState<AppState>(
    'huanlashou.v1',
    DEFAULT_STATE,
    isValidAppState,
  );

  const [resolvedUrls, setResolvedUrls] = useState<Record<string, string>>({});
  const [sceneAspectRatio, setSceneAspectRatio] = useState<string>('1:1');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Hydrate mediaId -> URL for rendering
  useEffect(() => {
    if (!hydrated) return;
    const ids = [
      appState.sceneMedia?.mediaId,
      appState.handleRefMedia?.mediaId,
      appState.extraRefMedia?.mediaId,
      appState.resultMediaId,
    ].filter((id): id is string => Boolean(id));

    for (const mediaId of ids) {
      if (resolvedUrls[mediaId]) continue;
      let cancelled = false;
      Flow.media
        .getUrl({ mediaId })
        .then(({ url }) => {
          if (!cancelled) {
            setResolvedUrls((prev) => ({ ...prev, [mediaId]: url }));
          }
        })
        .catch(() => {
          if (!cancelled) {
            setAppState((prev) => ({
              ...prev,
              sceneMedia:
                prev.sceneMedia?.mediaId === mediaId ? null : prev.sceneMedia,
              handleRefMedia:
                prev.handleRefMedia?.mediaId === mediaId
                  ? null
                  : prev.handleRefMedia,
              extraRefMedia:
                prev.extraRefMedia?.mediaId === mediaId
                  ? null
                  : prev.extraRefMedia,
              resultMediaId:
                prev.resultMediaId === mediaId ? null : prev.resultMediaId,
            }));
          }
        });
      return () => {
        cancelled = true;
      };
    }
  }, [
    hydrated,
    appState.sceneMedia?.mediaId,
    appState.handleRefMedia?.mediaId,
    appState.extraRefMedia?.mediaId,
    appState.resultMediaId,
    resolvedUrls,
    setAppState,
  ]);

  const sceneUrl = appState.sceneMedia
    ? resolvedUrls[appState.sceneMedia.mediaId] ?? null
    : null;
  const handleRefUrl = appState.handleRefMedia
    ? resolvedUrls[appState.handleRefMedia.mediaId] ?? null
    : null;
  const extraRefUrl = appState.extraRefMedia
    ? resolvedUrls[appState.extraRefMedia.mediaId] ?? null
    : null;
  const resultUrl = appState.resultMediaId
    ? resolvedUrls[appState.resultMediaId] ?? null
    : null;

  const handleSelectScene = useCallback(
    (media: PersistedMedia) => {
      setErrorMsg(null);
      setShowOriginal(false);
      setAppState((prev) => ({ ...prev, sceneMedia: media }));
    },
    [setAppState],
  );

  const handleSelectHandleRef = useCallback(
    (media: PersistedMedia) => {
      setErrorMsg(null);
      setAppState((prev) => ({ ...prev, handleRefMedia: media }));
    },
    [setAppState],
  );

  const handleSelectExtraRef = useCallback(
    (media: PersistedMedia) => {
      setErrorMsg(null);
      setAppState((prev) => ({ ...prev, extraRefMedia: media }));
    },
    [setAppState],
  );

  const handleGenerate = async () => {
    if (!appState.sceneMedia || !appState.handleRefMedia || isGenerating) {
      return;
    }

    setErrorMsg(null);
    setIsGenerating(true);
    setShowOriginal(false);

    try {
      const referenceImageMediaIds = [
        appState.sceneMedia.mediaId,
        appState.handleRefMedia.mediaId,
      ];
      if (appState.extraRefMedia) {
        referenceImageMediaIds.push(appState.extraRefMedia.mediaId);
      }

      const prompt = buildHandleReplacementPrompt(
        Boolean(appState.extraRefMedia),
        appState.instructions,
      );

      const { mediaId } = await Flow.generate.image({
        prompt,
        referenceImageMediaIds,
        aspectRatio: sceneAspectRatio,
        modelDisplayName: '🍌 Nano Banana 2.1',
      });

      setAppState((prev) => ({ ...prev, resultMediaId: mediaId }));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : '生成失败，请稍后重试。';
      setErrorMsg(message);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownload = async () => {
    if (!appState.resultMediaId || isDownloading) return;
    setIsDownloading(true);
    setErrorMsg(null);
    try {
      const { base64, mimeType } = await Flow.media.getBase64({
        mediaId: appState.resultMediaId,
      });
      const ext = EXT_MAP[mimeType] ?? 'png';
      const safeMime = (
        mimeType in EXT_MAP ? mimeType : 'image/png'
      ) as keyof typeof EXT_MAP & Parameters<typeof Flow.download>[0]['mimeType'];

      await Flow.download({
        base64,
        mimeType: safeMime,
        filename: `huanlashou_result.${ext}`,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : '下载失败，请稍后重试。';
      setErrorMsg(message);
    } finally {
      setIsDownloading(false);
    }
  };

  const canGenerate =
    Boolean(appState.sceneMedia && appState.handleRefMedia) && !isGenerating;

  const isWaitingForResultUrl = Boolean(
    appState.resultMediaId && !resolvedUrls[appState.resultMediaId],
  );

  const activePreviewUrl = showOriginal
    ? sceneUrl
    : resultUrl ?? sceneUrl;

  return (
    <div className="flex flex-col md:flex-row h-full min-h-0 overflow-hidden bg-[#f7f6f2] text-stone-900">
      {/* Main Viewport: top on <md, right on md+ */}
      <main className="order-1 md:order-2 shrink-0 min-h-[240px] max-h-[42vh] md:max-h-none md:min-h-0 md:flex-1 overflow-hidden flex flex-col bg-[#efede7] border-b md:border-b-0 md:border-l border-stone-200/80">
        {/* Viewport Toolbar */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-2.5 bg-white/80 backdrop-blur-sm border-b border-stone-200/80">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-stone-700">
              {resultUrl
                ? showOriginal
                  ? '原场景图'
                  : '换拉手结果'
                : sceneUrl
                  ? '场景图预览'
                  : '效果预览区'}
            </span>
            {resultUrl && (
              <span className="hidden sm:inline-block text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                已生成
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {resultUrl && sceneUrl && (
              <button
                type="button"
                onClick={() => setShowOriginal((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-white border border-stone-200 text-stone-700 hover:bg-stone-50 transition-colors"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                {showOriginal ? '查看效果图' : '对比原图'}
              </button>
            )}

            {appState.resultMediaId && (
              <button
                type="button"
                onClick={handleDownload}
                disabled={isDownloading || isWaitingForResultUrl}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#1c1917] text-white hover:bg-stone-800 disabled:opacity-50 transition-colors"
              >
                {isDownloading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                下载原图
              </button>
            )}
          </div>
        </div>

        {/* Image Stage */}
        <div className="relative flex-1 min-h-0 p-4 md:p-6 flex items-center justify-center overflow-hidden">
          {isGenerating || isWaitingForResultUrl ? (
            <div className="flex flex-col items-center justify-center gap-3 text-center p-6 rounded-xl bg-white/90 border border-stone-200 shadow-sm">
              <Loader2 className="w-8 h-8 text-[#c25e38] animate-spin" />
              <div>
                <p className="text-sm font-semibold text-stone-800">
                  正在替换拉手...
                </p>
                <p className="text-xs text-stone-500 mt-1">
                  正在保持原场景光线与材质不变，精细贴合新拉手
                </p>
              </div>
            </div>
          ) : activePreviewUrl ? (
            <img
              src={activePreviewUrl}
              alt={showOriginal ? '原场景图' : '换拉手结果'}
              onLoad={(e) => {
                if (!resultUrl || showOriginal) {
                  const img = e.currentTarget;
                  if (img.naturalWidth && img.naturalHeight) {
                    setSceneAspectRatio(
                      pickClosestAspectRatio(
                        img.naturalWidth,
                        img.naturalHeight,
                      ),
                    );
                  }
                }
              }}
              className="w-full h-full object-contain rounded-lg shadow-sm"
            />
          ) : (
            <div className="max-w-sm text-center space-y-2.5 p-6 rounded-xl bg-white/70 border border-stone-200/80">
              <div className="w-11 h-11 mx-auto rounded-full bg-stone-100 border border-stone-200 flex items-center justify-center text-stone-400">
                <Sparkles className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold text-stone-800">
                上传图片后即可生成效果图
              </p>
              <p className="text-xs text-stone-500 leading-relaxed">
                先上传场景图，再上传要换成的拉手参考图，需要时再加补充参考图或说明，然后点生成。
              </p>
            </div>
          )}
        </div>
      </main>

      {/* Controls Sidebar: scrollable bottom on <md, left column on md+ */}
      <aside className="order-2 md:order-1 flex-1 min-h-0 overflow-y-auto w-full md:w-80 lg:w-96 md:flex-none md:shrink-0 md:h-full bg-white flex flex-col">
        <div className="p-4 space-y-4 flex-1">
          {/* Short Usage Guide */}
          <div className="p-3 rounded-lg bg-[#f7f6f2] border border-stone-200/80">
            <p className="text-xs text-stone-600 leading-relaxed">
              先上传场景图，再上传要换成的拉手参考图，需要时再加补充参考图或说明，然后点生成。
            </p>
          </div>

          {/* 1. 场景图 (Required) */}
          <ImageDropSlot
            slotId="scene-image"
            label="场景图"
            required
            hint="柜门、抽屉或家具上已装拉手的照片"
            media={appState.sceneMedia}
            previewUrl={sceneUrl}
            onSelect={handleSelectScene}
            onClear={() =>
              setAppState((prev) => ({ ...prev, sceneMedia: null }))
            }
          />

          {/* 2. 拉手参考图 (Required) */}
          <ImageDropSlot
            slotId="handle-ref-image"
            label="拉手参考图"
            required
            hint="目标拉手产品图（造型或颜色样品）"
            media={appState.handleRefMedia}
            previewUrl={handleRefUrl}
            onSelect={handleSelectHandleRef}
            onClear={() =>
              setAppState((prev) => ({ ...prev, handleRefMedia: null }))
            }
          />

          {/* 3. 补充参考图（可选） */}
          <ImageDropSlot
            slotId="extra-ref-image"
            label="补充参考图（可选）"
            hint="需要单独取颜色或造型时上传第二张参考图"
            media={appState.extraRefMedia}
            previewUrl={extraRefUrl}
            onSelect={handleSelectExtraRef}
            onClear={() =>
              setAppState((prev) => ({ ...prev, extraRefMedia: null }))
            }
          />

          {/* 4. 说明（可选） */}
          <div className="space-y-1.5">
            <label
              htmlFor="instructions-input"
              className="block text-xs font-semibold text-stone-800"
            >
              说明（可选）
            </label>
            <textarea
              id="instructions-input"
              rows={3}
              value={appState.instructions}
              onChange={(e) =>
                setAppState((prev) => ({
                  ...prev,
                  instructions: e.target.value,
                }))
              }
              placeholder="例如：只改颜色、换成云朵、两个都换成黄色星星（留空则默认全部换成拉手参考图的造型和颜色）"
              className="w-full rounded-lg border border-stone-200 bg-stone-50/50 px-3 py-2 text-xs text-stone-800 placeholder:text-stone-400 focus:outline-none focus:border-[#c25e38] focus:bg-white transition-colors resize-none"
            />
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-snug">{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Sticky Bottom Generate CTA */}
        <div className="sticky bottom-0 p-4 bg-white/95 backdrop-blur-sm border-t border-stone-200/80">
          <button
            type="button"
            onClick={handleGenerate}
            disabled={!canGenerate}
            className="w-full h-11 rounded-lg bg-[#c25e38] hover:bg-[#a94f2d] disabled:bg-stone-200 disabled:text-stone-400 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer disabled:cursor-not-allowed"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                正在生成...
              </>
            ) : appState.resultMediaId ? (
              <>
                <RefreshCw className="w-4 h-4" />
                重新生成
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                生成
              </>
            )}
          </button>
        </div>
      </aside>
    </div>
  );
}

export default App;
