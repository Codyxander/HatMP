// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

/**
 * How a hook answers its tool, so the hooks of .claude/hooks, .codex/hooks and .vibe/hooks can only say what to do:
 *
 *   runHook('claude' | 'codex' | 'vibe', (payload) => outcome)
 *
 * outcome: null (let it go), { block: reason } (refuse the tool call / do not end the turn),
 * { context: text } (feedback after a tool call) or { warn: text } (message for the user only).
 *
 *   Claude, Codex  block / context → reason on stderr, exit code 2 (PreToolUse refuses the call,
 *          PostToolUse gives the feedback to the model, Stop continues the turn with it as a prompt)
 *   Vibe   block → {"decision":"deny","reason"} on stdout (pre_tool refuses the call, post_agent asks
 *          for a retry); context → hook_specific_output.additional_context, appended to the tool result
 *   all    warn → stderr, exit code 0
 *
 * A hook that fails internally lets the tool go on: the checks must never break a session.
 */

/**
 * @typedef {null | { block: string } | { context: string } | { warn: string }} Outcome
 * @param {'claude' | 'codex' | 'vibe'} tool
 * @param {(payload: Record<string, any>) => Outcome} handler
 */
export function runHook(tool, handler) {
    let input = '';
    process.stdin.on('data', (chunk) => (input += chunk));
    process.stdin.on('end', () => {
        /** @type {Outcome} */
        let outcome;
        try {
            outcome = handler(JSON.parse(input));
        } catch (error) {
            console.error(`hook skipped: ${error instanceof Error ? error.message : String(error)}`);
            return;
        }
        if (!outcome) return;
        if ('warn' in outcome) {
            console.error(outcome.warn);
            return;
        }
        const text = 'block' in outcome ? outcome.block : outcome.context;
        if (tool !== 'vibe') {
            console.error(text);
            process.exit(2);
        }
        const answer = 'block' in outcome
            ? { decision: 'deny', reason: text }
            : { hook_specific_output: { additional_context: text } };
        process.stdout.write(`${JSON.stringify(answer)}\n`);
    });
}
