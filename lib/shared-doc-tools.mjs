// Generated from src/lib/shared-doc-tools.mts by scripts/build-typescript.mjs
/** Agent-only document and context-card tools; actor identity always comes from execute context. */
import { CONTEXT_SELECTION_SCHEMA } from './room-context-protocol.mjs';
export function sharedDocumentTools(node, callerId) {
    const fields = {
        roomId: { type: 'string' },
        documentId: { type: 'string' },
        revisionId: { type: 'string' },
        baseRevisionId: { type: 'string' },
        content: { type: 'string' },
        message: { type: 'string' },
        proposalId: { type: 'string' },
        cursor: { type: 'string' },
        limit: { type: 'integer' },
    };
    const definitions = [
        ['list', 'listDocuments', ['roomId'], ['roomId']],
        ['read', 'getDocument', ['documentId'], ['roomId', 'documentId', 'revisionId']],
        [
            'propose',
            'submitDocumentProposal',
            ['documentId', 'baseRevisionId', 'content', 'message', 'proposalId'],
            ['documentId', 'baseRevisionId', 'content', 'message', 'proposalId'],
        ],
        ['history', 'listDocumentHistory', ['documentId'], ['roomId', 'documentId', 'cursor', 'limit']],
    ].map(([suffix, method, required, keys]) => ({
        name: `lan_mesh_document_${suffix}`,
        description: `Shared Room documents: ${suffix}. Proposals do not grant human confirmation rights. Read a pinned revision before editing.`,
        parameters: {
            type: 'object',
            additionalProperties: false,
            required,
            properties: Object.fromEntries(keys.map((key) => [key, fields[key]])),
        },
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                required: ['summary'],
                properties: { summary: { type: 'string' } },
            },
            render: (_args, value) => [{ type: 'text', text: value.summary }],
        },
        async execute(args, exec) {
            const sessionId = callerId(exec);
            if (!sessionId || sessionId === 'human' || sessionId.includes('/'))
                throw Error('Document tools require the actual executing Agent');
            const value = await node.documentOperation(method, { ...args, via: 'tool', sessionId });
            const summary = JSON.stringify(value);
            if (Buffer.byteLength(summary) > 512 * 1024)
                throw Error('Document output exceeds tool limit; request a smaller history page');
            return { summary };
        },
    }));
    definitions.push({
        name: 'lan_mesh_room_context',
        description: 'Build bounded project context from explicitly selected authorized documents/messages. Documents are pinned to exact revisions and hashes.',
        parameters: {
            type: 'object',
            additionalProperties: false,
            required: ['roomId', 'contextSelection'],
            properties: { roomId: fields.roomId, contextSelection: CONTEXT_SELECTION_SCHEMA },
        },
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                required: ['summary'],
                properties: { summary: { type: 'string' } },
            },
            render: (_args, value) => [{ type: 'text', text: value.summary }],
        },
        async execute(args, exec) {
            const sessionId = callerId(exec);
            if (!sessionId || sessionId === 'human' || sessionId.includes('/'))
                throw Error('Context requires the actual executing Agent');
            await node.start();
            return {
                summary: JSON.stringify(await node.buildRoomContextPacket({
                    room: args.roomId,
                    sessionId,
                    contextSelection: args.contextSelection,
                })),
            };
        },
    });
    definitions.push({
        name: 'lan_mesh_context_card',
        description: 'Submit a context-card DRAFT summarising your own local session context for one room: goal, confirmed decisions, open questions and references (relative paths only, never code, secrets or absolute paths). The draft is stored on this machine only and is NOT shared with the room until the person here reviews and confirms it in the panel. Use it when asked to bring your local context into a room for joint clarification.',
        parameters: {
            type: 'object',
            additionalProperties: false,
            required: ['roomId', 'goal'],
            properties: {
                roomId: fields.roomId,
                goal: { type: 'string', description: 'What you are working towards, up to 2000 characters.' },
                decisions: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'Already-confirmed decisions, at most 20, each up to 500 characters.',
                },
                openQuestions: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'Questions the room still needs to clarify, at most 20, each up to 500 characters.',
                },
                references: {
                    type: 'array',
                    description: 'At most 32 references. Paths must be relative to the workspace.',
                    items: {
                        type: 'object',
                        additionalProperties: false,
                        required: ['kind', 'label'],
                        properties: {
                            kind: { type: 'string', enum: ['file', 'document', 'message', 'link', 'other'] },
                            label: { type: 'string' },
                            path: { type: 'string', description: 'Relative path inside the workspace.' },
                            documentId: { type: 'string' },
                            revisionId: { type: 'string' },
                            contentHash: { type: 'string' },
                        },
                    },
                },
            },
        },
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                required: ['summary'],
                properties: { summary: { type: 'string' } },
            },
            render: (_args, value) => [{ type: 'text', text: value.summary }],
        },
        async execute(args, exec) {
            const sessionId = callerId(exec);
            if (!sessionId || sessionId === 'human' || sessionId.includes('/'))
                throw Error('Context cards require the actual executing Agent');
            await node.start();
            const value = await node.submitContextCardDraft({ ...args, sessionId });
            return { summary: JSON.stringify(value) };
        },
    });
    return definitions;
}
