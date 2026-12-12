import React, { useEffect, useState } from 'react';
import {
  Clock,
  Film,
  Maximize2,
  Monitor,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { buildFileStreamUrl } from '../api/client';
import type { DemoItem } from '../types/api';
import { formatTimecode } from '../utils/format';

interface DemoLightboxModalProps {
  demo: DemoItem | null;
  pipelineComingSoon?: boolean;
  onClose: () => void;
  onCreateWithPipeline: (demo: DemoItem) => void;
}

export const DemoLightboxModal: React.FC<DemoLightboxModalProps> = ({
  demo,
  pipelineComingSoon = false,
  onClose,
  onCreateWithPipeline,
}) => {
  const [aspectMode, setAspectMode] = useState<'16:9' | '9:16'>('16:9');

  useEffect(() => {
    if (!demo) return;
    if (demo.videoUrl16x9) {
      setAspectMode('16:9');
    } else if (demo.videoUrl9x16) {
      setAspectMode('9:16');
    }
  }, [demo]);

  useEffect(() => {
    if (!demo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [demo, onClose]);

  if (!demo) return null;

  const has16x9 = Boolean(demo.videoUrl16x9);
  const has9x16 = Boolean(demo.videoUrl9x16);
  const activeUrl =
    aspectMode === '9:16' && demo.videoUrl9x16
      ? buildFileStreamUrl(demo.videoUrl9x16)
      : demo.videoUrl16x9
        ? buildFileStreamUrl(demo.videoUrl16x9)
        : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[92vh] w-full max-w-[1040px] flex-col overflow-hidden rounded-2xl border border-white/[0.11] bg-[#14171e] shadow-[0_32px_90px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="truncate text-[15px] font-semibold text-[#f7f2e8]">
                {demo.title}
              </h3>
              <span className="shrink-0 rounded-md border border-[#d4a853]/30 bg-[#d4a853]/12 px-2 py-0.5 text-[11px] text-[#e5bf72]">
                {demo.style}
              </span>
            </div>
            <p className="mt-0.5 truncate text-[12px] text-[#928c82]">{demo.subtitle}</p>
          </div>

          <div className="flex items-center gap-2">
            {/* 16:9 / 9:16 Switcher */}
            {has16x9 && has9x16 && (
              <div className="flex items-center rounded-lg border border-white/[0.09] bg-[#0f1115] p-0.5">
                <button
                  type="button"
                  onClick={() => setAspectMode('16:9')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                    aspectMode === '16:9'
                      ? 'bg-[#e04f3e] text-white'
                      : 'text-[#9b958b] hover:text-[#f5f0e6]'
                  }`}
                >
                  <Monitor className="h-3.5 w-3.5" />
                  16:9 横屏
                </button>
                <button
                  type="button"
                  onClick={() => setAspectMode('9:16')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                    aspectMode === '9:16'
                      ? 'bg-[#e04f3e] text-white'
                      : 'text-[#9b958b] hover:text-[#f5f0e6]'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  9:16 竖屏
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[#948e84] transition-colors hover:bg-white/[0.07] hover:text-[#f5f0e6]"
              title="关闭 (Esc)"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Video Stage */}
        <div className="relative flex min-h-[320px] flex-1 items-center justify-center bg-[#0a0c10] p-4">
          {activeUrl ? (
            <video
              key={activeUrl}
              src={activeUrl}
              poster={demo.posterUrl ? buildFileStreamUrl(demo.posterUrl) : undefined}
              controls
              autoPlay
              playsInline
              className={`rounded-xl bg-black shadow-2xl ${
                aspectMode === '9:16'
                  ? 'max-h-[60vh] aspect-[9/16]'
                  : 'max-h-[60vh] w-full max-w-[920px] aspect-video'
              }`}
            />
          ) : (
            <div
              className={`flex h-[360px] w-full max-w-[680px] flex-col items-center justify-center rounded-xl border border-white/[0.08] bg-gradient-to-br p-8 text-center ${
                demo.accentGradient || 'from-[#e04f3e]/25 via-[#1c2029] to-[#11141a]'
              }`}
            >
              <Film className="mb-3 h-10 w-10 text-[#d4a853]" />
              <div className="text-[15px] font-medium text-[#f5f0e6]">{demo.title}</div>
              <p className="mt-2 max-w-md text-[12.5px] text-[#a7a196]">
                启动本地后端服务（<code className="font-mono text-[#e5be70]">http://127.0.0.1:3847</code>）后即可直接流畅播放本地高清成片（支持 Range 拖动与 16:9 / 9:16 无缝切换）。
              </p>
            </div>
          )}
        </div>

        {/* Metadata + CTA Footer */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.07] bg-[#161920] px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            {demo.durationSec > 0 && (
              <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-1 font-mono text-[11px] text-[#cfc9bd]">
                <Clock className="h-3 w-3 text-[#d4a853]" />
                {formatTimecode(demo.durationSec)}
              </span>
            )}
            {demo.resolution && (
              <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-1 font-mono text-[11px] text-[#b4aea2]">
                <Maximize2 className="h-3 w-3 text-[#8d887e]" />
                {demo.resolution}
              </span>
            )}
            {demo.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-md bg-white/[0.04] px-2 py-1 text-[11px] text-[#aba599]"
              >
                #{tag}
              </span>
            ))}
          </div>

          {!demo.isPlaceholder && !pipelineComingSoon ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onCreateWithPipeline(demo);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#e04f3e] to-[#c93e30] px-4 py-2 text-[13px] font-medium text-white shadow-[0_8px_20px_-8px_rgba(224,79,62,0.85)] transition-all hover:brightness-110"
            >
              <Sparkles className="h-4 w-4" />
              用同款管线创作
            </button>
          ) : (
            <span className="rounded-xl border border-[#d4a853]/30 bg-[#d4a853]/10 px-3.5 py-2 text-[12px] font-medium text-[#e6c173]">
              该拓展管线即将开放接入
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
