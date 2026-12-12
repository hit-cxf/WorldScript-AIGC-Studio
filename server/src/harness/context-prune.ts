import type { AgentMessage } from '@earendil-works/pi-agent-core';

const KEEP_RECENT_TURNS = 2;
const MAX_OLD_TOOL_TEXT_CHARS = 8_000;
const KEEP_HEAD_CHARS = 3_500;
const KEEP_TAIL_CHARS = 2_000;

function truncateToolText(text: string): string {
  if (text.length <= MAX_OLD_TOOL_TEXT_CHARS) return text;
  const omitted = text.length - KEEP_HEAD_CHARS - KEEP_TAIL_CHARS;
  return `${text.slice(0, KEEP_HEAD_CHARS)}\n\n... [${omitted} chars truncated from older tool output to save context tokens] ...\n\n${text.slice(-KEEP_TAIL_CHARS)}`;
}

/**
 * `transformContext` hook for Pi Agent:
 * 1. Leaves leading `system` messages 100% untouched so DashScope automatic prefix cache hits!
 * 2. Strips stale base64 images from older turns (beyond the last 2 assistant turns), replacing
 *    them with compact text placeholders so multimodal sessions never snowball token cost.
 * 3. Truncates oversized text outputs in older tool results.
 */
export async function pruneStaleMediaAndLogs(messages: AgentMessage[]): Promise<AgentMessage[]> {
  // Find index cutoff for the last KEEP_RECENT_TURNS assistant messages
  let assistantSeen = 0;
  let cutoffIndex = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'assistant') {
      assistantSeen++;
      if (assistantSeen >= KEEP_RECENT_TURNS) {
        cutoffIndex = i;
        break;
      }
    }
  }

  if (assistantSeen < KEEP_RECENT_TURNS) {
    return messages;
  }

  return messages.map((msg, idx) => {
    if (idx >= cutoffIndex || msg.role === 'system') {
      return msg;
    }

    if (msg.role === 'toolResult' && Array.isArray(msg.content)) {
      let changed = false;
      const nextContent = msg.content.map((block) => {
        if (block.type === 'image') {
          changed = true;
          return {
            type: 'text' as const,
            text: `[Earlier inspected image (${block.mimeType}) omitted to preserve context budget; facts are already in prior assistant notes]`,
          };
        }
        if (block.type === 'text' && block.text.length > MAX_OLD_TOOL_TEXT_CHARS) {
          changed = true;
          return {
            type: 'text' as const,
            text: truncateToolText(block.text),
          };
        }
        return block;
      });
      return changed ? { ...msg, content: nextContent } : msg;
    }

    if (msg.role === 'user' && Array.isArray(msg.content)) {
      let changed = false;
      const nextContent = msg.content.map((block) => {
        if (block.type === 'image') {
          changed = true;
          return {
            type: 'text' as const,
            text: `[Earlier user image (${block.mimeType}) omitted to preserve context budget]`,
          };
        }
        return block;
      });
      return changed ? { ...msg, content: nextContent } : msg;
    }

    return msg;
  });
}
