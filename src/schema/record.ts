import { z } from 'zod';
import { CustomerFeedbackSignalSchema, TriageSignalSchema, RoutingDecisionSchema } from './signal';

export const ACTION_STATUS_ENUM = {
	NEW: 'new',
	ESCALATED: 'escalated',
	AWAITING_CLARIFICATION: 'awaiting_clarification',
	QUEUED: 'queued',
	LOGGED: 'logged',
}

export const TicketStatusEnum = z.enum(ACTION_STATUS_ENUM)

export const ActionExecutionResultSchema = z.object({
	handler: z.string(),
	executedAt: z.iso.datetime(),
	outputMessage: z.string(),
	assignedQueue: z.string().optional(),
	followUpQuestions: z.array(z.string()).optional()
});

export const ClarificationMessageSchema = z.object({
	role: z.enum(["assistant", "user"]),
	text: z.string().min(1),
	timestamp: z.iso.datetime(),
});

export const FeedbackRecordSchema = z.object({
	id: z.string(),
	createdAt: z.iso.datetime(),
	updatedAt: z.iso.datetime(),
	status: TicketStatusEnum,
	input: CustomerFeedbackSignalSchema,
	triage: TriageSignalSchema,
	decision: RoutingDecisionSchema,
	execution: ActionExecutionResultSchema.optional(),
	retrievedContextIds: z.array(z.string()).optional(),
	clarificationHistory: z.array(ClarificationMessageSchema).default([]),
	turnCount: z.number().int().nonnegative().default(0)
});

export type TicketStatus = z.infer<typeof TicketStatusEnum>;
export type ActionExecutionResult = z.infer<typeof ActionExecutionResultSchema>;
export type ClarificationMessage = z.infer<typeof ClarificationMessageSchema>;

export type FeedbackRecord = z.infer<typeof FeedbackRecordSchema>;
