import React, { useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  Brain,
  CheckCircle2,
  Clock,
  Cpu,
  FileText,
  Loader2,
  Wrench,
} from 'lucide-react';
import type { FileChipRef, SubagentRecord, SubagentStep } from '../types/api';
import { formatTokens, normalizePathForCompare } from '../utils/format';

interface SubagentsPanelProps {
  subagents: SubagentRecord[];
  selectedId: string | null;
  onSelectId: (id: string | null) => void;
  onOpenFile: (path: string, name?: string) => void;
}

const ROLE_COLORS: Record<string, string> = {
  MediaScout: 'text-sky-300 bg-sky-500/15 border-sky-400/30',
  ScriptDirector: 'text-[#ebca7f] bg-[#d4a853]/15 border-[#d4a853]/35',
  VisualQA: 'text-[#f39387] bg-[#e04f3e]/15 border-[#e04f3e]/35',
  AudioQA: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/35',
};

function dedupeFileRefs(refs: FileChipRef[]): FileChipRef[] {
  const seen = new Set<string>();
  const out: FileChipRef[] = [];
  for (const ref of refs) {
    if (!ref?.path) continue;
    const key = normalizePathForCompare(ref.path);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(ref);
    }
  }
  return out;
}

/**
 * Visually coalesce legacy persisted start+end tool steps (including interleaved parallel tool calls)
 * into one clean tool card per tool call.
 */
function coalesceSubagentSteps(steps: SubagentStep[]): SubagentStep[] {
  const result: SubagentStep[] = [];
  const toolIndexById = new Map<string, number>();

  for (const step of steps) {
    const tcId = step.type === 'tool' ? step.toolCallId || step.toolCall?.id : undefined;

    if (tcId && toolIndexById.has(tcId)) {
      const idx = toolIndexById.get(tcId)!;
      const prev = result[idx];
      const mergedFileRefs = dedupeFileRefs([
        ...(prev.fileRefs ?? []),
        ...(prev.toolCall?.fileRefs ?? []),
        ...(step.fileRefs ?? []),
        ...(step.toolCall?.fileRefs ?? []),
      ]);
      const nextContent =
        step.content && !step.content.startsWith('调用工具 ') ? step.content : prev.content;

      result[idx] = {
        ...prev,
        ...step,
        id: prev.id || step.id,
        toolCallId: tcId,
        content: nextContent,
        toolCall:
          step.toolCall || prev.toolCall
            ? {
                ...(prev.toolCall ?? { id: tcId, name: 'tool', status: 'done' as const }),
                ...(step.toolCall ?? {}),
                params: step.toolCall?.params ?? prev.toolCall?.params,
                startedAt: prev.toolCall?.startedAt ?? step.toolCall?.startedAt,
                fileRefs: mergedFileRefs.length > 0 ? mergedFileRefs : undefined,
              }
            : undefined,
        fileRefs: mergedFileRefs.length > 0 ? mergedFileRefs : undefined,
      };
      continue;
    }

    // Fallback for consecutive legacy tool steps missing toolCallId
    const prev = result[result.length - 1];
    if (
      !tcId &&
      step.type === 'tool' &&
      prev?.type === 'tool' &&
      prev.toolCall?.status === 'running' &&
      prev.toolCall?.name &&
      prev.toolCall.name === step.toolCall?.name &&
      step.toolCall?.status !== 'running'
    ) {
      const mergedFileRefs = dedupeFileRefs([
        ...(prev.fileRefs ?? []),
        ...(prev.toolCall?.fileRefs ?? []),
        ...(step.fileRefs ?? []),
        ...(step.toolCall?.fileRefs ?? []),
      ]);
      result[result.length - 1] = {
        ...prev,
        ...step,
        id: prev.id || step.id,
        content:
          step.content && !step.content.startsWith('调用工具 ') ? step.content : prev.content,
        toolCall: {
          ...prev.toolCall,
          ...step.toolCall,
          params: step.toolCall?.params ?? prev.toolCall?.params,
          fileRefs: mergedFileRefs.length > 0 ? mergedFileRefs : undefined,
        },
        fileRefs: mergedFileRefs.length > 0 ? mergedFileRefs : undefined,
      };
      continue;
    }

    if (tcId) {
      toolIndexById.set(tcId, result.length);
    }
    const ownFileRefs = dedupeFileRefs([
      ...(step.fileRefs ?? []),
      ...(step.toolCall?.fileRefs ?? []),
    ]);
    result.push({
      ...step,
      fileRefs: ownFileRefs.length > 0 ? ownFileRefs : undefined,
    });
  }

  return result;
}

/**
 * Strip Markdown table/formatting tokens so list cards show clean readable prose instead of `|---|---|`.
 */
function summarizeMarkdownForCard(md: string): string {
  const lines = md
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => {
      if (!line) return false;
      // Drop pure Markdown table separator lines like |---|---|---|
      if (/^\|?[\s:-]+\|[\s|:-]*$/.test(line)) return false;
      return true;
    })
    .map((line) =>
      line
        .replace(/^#{1,6}\s+/, '')
        .replace(/^>\s*/, '')
        .replace(/^[-*+]\s+/, '')
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .replace(/\s*\|\s*/g, ' · ')
        .replace(/\*\*(.*?)\*\*/g, '$1')
        .replace(/__(.*?)__/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .trim()
    )
    .filter(Boolean);

  return lines.join('  ');
}

export const SubagentsPanel: React.FC<SubagentsPanelProps> = ({
  subagents,
  selectedId,
  onSelectId,
  onOpenFile,
}) => {
  const selected = subagents.find((s) => s.id === selectedId) ?? null;

  const coalescedSelectedSteps = useMemo(
    () => (selected ? coalesceSubagentSteps(selected.steps) : []),
    [selected]
  );

  const statusBadge = (status: SubagentRecord['status']) => {
    switch (status) {
      case 'running':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-[#d4a853]/35 bg-[#d4a853]/12 px-2 py-0.5 text-[10.5px] font-medium text-[#ebca7f]">
            <Loader2 className="h-3 w-3 animate-spin" />
            运行中
          </span>
        );
      case 'error':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/12 px-2 py-0.5 text-[10.5px] font-medium text-rose-300">
            <AlertCircle className="h-3 w-3" />
            异常
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-[#4ea88a]/35 bg-[#4ea88a]/12 px-2 py-0.5 text-[10.5px] font-medium text-[#70c9ab]">
            <CheckCircle2 className="h-3 w-3" />
            已完成
          </span>
        );
    }
  };

  if (subagents.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03] text-[#78736a]">
          <Bot className="h-6 w-6" />
        </div>
        <h3 className="mt-3 text-[13.5px] font-medium text-[#e6e0d5]">暂无子智能体记录</h3>
        <p className="mt-1.5 max-w-[260px] text-[12px] leading-relaxed text-[#7f7a71]">
          当主控 Agent 委派 MediaScout、ScriptDirector、VisualQA 或 AudioQA 时，它们的实时进度与完整调用轨迹会在此呈现。
        </p>
      </div>
    );
  }

  if (selected) {
    const hasSummaryAlreadyInMessage =
      Boolean(selected.summary) &&
      coalescedSelectedSteps.some(
        (st) => st.type === 'message' && st.content?.trim() === selected.summary?.trim()
      );

    return (
      <div className="flex h-full flex-col">
        {/* Detail Header */}
        <div className="shrink-0 border-b border-white/[0.07] bg-[#14171e] px-4 py-3">
          <button
            type="button"
            onClick={() => onSelectId(null)}
            className="mb-2 inline-flex items-center gap-1 text-[11.5px] text-[#9c968b] transition-colors hover:text-[#f5f0e6]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回子智能体列表 ({subagents.length})
          </button>

          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-[14px] font-semibold text-[#f7f2e8]">
                  {selected.name}
                </span>
                {statusBadge(selected.status)}
              </div>
              <p className="mt-0.5 text-[11.5px] text-[#8d887e]">{selected.role}</p>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-2 font-mono text-[10.5px] text-[#9b958b]">
            <span className="inline-flex items-center gap-1 rounded bg-white/[0.04] px-2 py-0.5">
              <Cpu className="h-3 w-3 text-[#d4a853]" />
              {selected.model}
            </span>
            <span className="rounded bg-white/[0.04] px-2 py-0.5">
              {coalescedSelectedSteps.length} 步骤
            </span>
            {typeof selected.durationMs === 'number' && (
              <span className="inline-flex items-center gap-1 rounded bg-white/[0.04] px-2 py-0.5">
                <Clock className="h-3 w-3 text-[#8d887e]" />
                {(selected.durationMs / 1000).toFixed(1)}s
              </span>
            )}
            {typeof selected.tokens === 'number' && selected.tokens > 0 && (
              <span className="rounded bg-white/[0.04] px-2 py-0.5">
                {formatTokens(selected.tokens)} tok
              </span>
            )}
          </div>
        </div>

        {/* Step-by-step Trace */}
        <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
          {coalescedSelectedSteps.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/[0.08] p-4 text-center text-[12px] text-[#7c776e]">
              {selected.status === 'running' ? '正在等待子智能体输出首个步骤…' : '无详细步骤记录'}
            </div>
          ) : (
            coalescedSelectedSteps.map((step: SubagentStep, index: number) => {
              const showToolContent =
                step.content &&
                !(
                  step.type === 'tool' &&
                  step.toolCall?.outputSummary &&
                  step.content.trim() === step.toolCall.outputSummary.trim()
                ) &&
                !(step.type === 'tool' && step.content.startsWith('调用工具 '));

              return (
                <div
                  key={step.id || `${selected.id}-step-${index}`}
                  className="rounded-xl border border-white/[0.07] bg-[#161920] p-3"
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-[#cfc9bd]">
                      {step.type === 'thought' && (
                        <Brain className="h-3.5 w-3.5 shrink-0 text-[#d4a853]" />
                      )}
                      {step.type === 'tool' &&
                        (step.toolCall?.status === 'running' ? (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#d4a853]" />
                        ) : step.toolCall?.status === 'error' ? (
                          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                        ) : (
                          <Wrench className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                        ))}
                      {step.type === 'message' && (
                        <Bot className="h-3.5 w-3.5 shrink-0 text-[#4ea88a]" />
                      )}
                      {step.type === 'error' && (
                        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                      )}
                      <span className="truncate">
                        {step.type === 'thought'
                          ? '思考推理'
                          : step.type === 'tool'
                            ? `工具调用 · ${step.toolCall?.name ?? 'tool'}`
                            : step.type === 'error'
                              ? '执行错误'
                              : '阶段结论'}
                      </span>
                    </span>

                    <div className="flex shrink-0 items-center gap-2 font-mono text-[10px] text-[#6d685f]">
                      {step.type === 'tool' && typeof step.toolCall?.durationMs === 'number' && (
                        <span className="text-[#8d887e]">
                          {step.toolCall.durationMs < 1000
                            ? `${step.toolCall.durationMs}ms`
                            : `${(step.toolCall.durationMs / 1000).toFixed(1)}s`}
                        </span>
                      )}
                      <span>#{index + 1}</span>
                    </div>
                  </div>

                  {step.type === 'message' && step.content ? (
                    <div className="studio-markdown studio-markdown-compact overflow-x-auto">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{step.content}</ReactMarkdown>
                    </div>
                  ) : showToolContent ? (
                    <div
                      className={`text-[12px] leading-relaxed whitespace-pre-wrap ${
                        step.type === 'thought'
                          ? 'font-mono text-[11px] text-[#b4ab99]'
                          : step.type === 'error'
                            ? 'text-rose-300'
                            : 'text-[#e6e0d5]'
                      }`}
                    >
                      {step.content}
                    </div>
                  ) : null}

                  {step.toolCall && (
                    <div className="mt-1.5 space-y-1.5">
                      {step.toolCall.params && (
                        <pre className="max-h-28 overflow-auto rounded-lg bg-[#0d0f14] p-2 font-mono text-[10.5px] text-[#b5afa3]">
                          {typeof step.toolCall.params === 'string'
                            ? step.toolCall.params
                            : JSON.stringify(step.toolCall.params, null, 2)}
                        </pre>
                      )}
                      {step.toolCall.outputSummary && (
                        <div className="max-h-40 overflow-auto rounded-lg border border-white/[0.05] bg-[#11141b] p-2 font-mono text-[10.5px] whitespace-pre-wrap text-[#dfd8cc]">
                          {step.toolCall.outputSummary}
                        </div>
                      )}
                    </div>
                  )}

                  {step.fileRefs && step.fileRefs.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {step.fileRefs.map((ref) => (
                        <button
                          key={ref.path}
                          type="button"
                          onClick={() => onOpenFile(ref.path, ref.name)}
                          className="inline-flex items-center gap-1 rounded-md border border-white/[0.09] bg-white/[0.04] px-2 py-0.5 font-mono text-[10.5px] text-[#ebe6dc] hover:border-[#d4a853]/55 hover:bg-[#d4a853]/12"
                        >
                          <FileText className="h-3 w-3 text-[#d4a853]" />
                          {ref.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {/* Render final summary card if summary is distinct from message steps */}
          {selected.summary && !hasSummaryAlreadyInMessage && (
            <div className="rounded-xl border border-[#4ea88a]/25 bg-[#151c1d] p-3">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-[#70c9ab]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                最终结论
              </div>
              <div className="studio-markdown studio-markdown-compact overflow-x-auto">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{selected.summary}</ReactMarkdown>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[11.5px] text-[#8d887e]">
          共委派 {subagents.length} 个子智能体，点击查看完整对话与工具轨迹
        </span>
      </div>

      <div className="space-y-2.5">
        {subagents.map((agent) => {
          const badgeStyle =
            ROLE_COLORS[agent.name] || 'text-[#d4a853] bg-[#d4a853]/12 border-[#d4a853]/30';
          const cleanStepCount = coalesceSubagentSteps(agent.steps).length;
          const cleanSummary = agent.summary ? summarizeMarkdownForCard(agent.summary) : '';

          return (
            <button
              key={agent.id}
              type="button"
              onClick={() => onSelectId(agent.id)}
              className="group w-full rounded-2xl border border-white/[0.08] bg-[#161920] p-3.5 text-left transition-all hover:border-[#d4a853]/45 hover:bg-[#1a1e27]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-[12px] font-semibold ${badgeStyle}`}
                  >
                    <Bot className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[13.5px] font-semibold text-[#f5f0e6] group-hover:text-white">
                      {agent.name}
                    </div>
                    <div className="truncate text-[11px] text-[#8d887e]">{agent.role}</div>
                  </div>
                </div>
                {statusBadge(agent.status)}
              </div>

              {cleanSummary && (
                <p className="mt-2.5 line-clamp-2 text-[12px] leading-relaxed text-[#bdb7ab]">
                  {cleanSummary}
                </p>
              )}

              <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5 font-mono text-[10.5px] text-[#868177]">
                <span className="truncate">{agent.model}</span>
                <div className="flex shrink-0 items-center gap-2.5">
                  <span>{cleanStepCount} 步骤</span>
                  {typeof agent.durationMs === 'number' && (
                    <span>{(agent.durationMs / 1000).toFixed(1)}s</span>
                  )}
                  {typeof agent.tokens === 'number' && agent.tokens > 0 && (
                    <span>{formatTokens(agent.tokens)} tok</span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
