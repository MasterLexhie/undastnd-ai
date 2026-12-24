import * as crypto from "node:crypto";
import { executeAction } from './actions/handlers';
import {
	FeedbackRecordSchema,
	ACTION_STATUS_ENUM,
	type FeedbackRecord,
	// ActionExecutionResultSchema,
	type ClarificationMessage
} from "./schema/record";
import {
	type CustomerFeedbackSignal,
	CustomerFeedbackSignalSchema, TriageResult,
	// RoutingDecisionSchema,
	// type TriageSignal
	// TriageSignalSchema
} from "./schema/signal";
import { routingDecision } from "./services/router";
import { FeedbackRepository } from "./storage/repository";
import { ContextRetriever, type KnowledgeChunk } from "./schema/context";
import { TriageOptions } from "./services/triage";

export type PipelineStage = "validation" | "triage" | "routing" | "action" | "persistence";
export type PipelineResult = { ok: true; record: FeedbackRecord } | { ok: false; stage: PipelineStage; error: string };

export type TriageFn = (input: CustomerFeedbackSignal, context?: KnowledgeChunk[], options?: TriageOptions,) => Promise<TriageResult>;

export interface PipelineDependencies {
	repository: FeedbackRepository;
	triageFeedback: TriageFn;
	retriever?: ContextRetriever;
	retrieverLimit?: number
	now?: () => string;
	createId?: () => string;
}

/*
* Pipeline is responsible for handling all caller handling, logging and future eval assertions much cleaner
* */

function buildMergedFeedbackText(
	originalText: string,
	history: ClarificationMessage[]
): string {
	if (history.length === 0) return originalText;

	const transcript = history
		.map((msg) => (msg.role === "assistant" ? `Follow-up asked: ${msg.text}` : `Customer reply: ${msg.text}`))
		.join("\n");

	return `${originalText}\n\n${transcript}`;
}

function formatFollowUpQuestions(questions?: string[]): string | null {
	if (!questions || questions.length === 0) return null;
	return questions.map((q) => `- ${q}`).join("\n");
}


export function createFeedbackPipeline(deps: PipelineDependencies) {
	const now = deps.now ?? (() => new Date().toISOString());
	const createId = deps.createId ?? (() => crypto.randomUUID())
	const retrieverLimit = deps.retrieverLimit ?? 3;

	async function run(rawInput: unknown): Promise<PipelineResult> {
		const parseInput = CustomerFeedbackSignalSchema.safeParse(rawInput);

		if (!parseInput.success) {
			return {
				ok: false,
				stage: "validation",
				error: parseInput.error.issues.map(err => err.message).join("; ") ?? parseInput.error.message
			}
		}

		const normalizedInput = { ...parseInput.data, id: parseInput.data.id ?? createId() };
		const context = deps.retriever
			? await deps.retriever.retrieve(normalizedInput.text, retrieverLimit)
			: undefined;

		const triageResult = await deps.triageFeedback(normalizedInput, context);
		if (!triageResult.ok) {
			return {
				ok: false,
				stage: "triage",
				error: triageResult.error
			}
		}

		const decision = routingDecision(normalizedInput, triageResult.data);
		const outcome = executeAction(decision);

		const timestamp = now();
		const existing = await deps.repository.findById(normalizedInput.id);

		const initialHistory: ClarificationMessage[] = [];
		if (outcome.status === ACTION_STATUS_ENUM.AWAITING_CLARIFICATION) {
			const questionText = formatFollowUpQuestions(
				"followUpQuestions" in outcome.execution ? outcome.execution.followUpQuestions : undefined
			)

			if (questionText) {
				initialHistory.push({
					role: "assistant",
					text: questionText,
					timestamp: now()
				})
			}
		}

		const recordCandidate: FeedbackRecord = {
			id: normalizedInput.id,
			createdAt: existing?.createdAt ?? timestamp,
			updatedAt: timestamp,
			status: outcome.status,
			input: normalizedInput,
			triage: triageResult.data,
			decision,
			execution: outcome.execution,
			retrievedContextIds: context?.map((c) => c.id) ?? [],
			clarificationHistory: initialHistory,
			turnCount: 0
		}

		const parsedRecord = FeedbackRecordSchema.safeParse(recordCandidate);
		if (!parsedRecord.success) {
			return {
				ok: false,
				stage: "persistence",
				error: parsedRecord.error.issues.map(err => err.message).join("; ") ?? parsedRecord.error.message
			}
		}

		await deps.repository.save(parsedRecord.data);
		return {
			ok: true,
			record: parsedRecord.data
		}

	}

	async function submitClarification(id: string, rawReplyText: string): Promise<PipelineResult> {
		const replyText = rawReplyText.trim();
		if (!rawReplyText) {
			return {
				ok: false,
				stage: "validation",
				error: "Clarification reply text cannot be empty"
			}
		}


		const existing = await deps.repository.findById(id);
		if (!existing) {
			return {
				ok: false,
				stage: "validation",
				error: `Feedback record not found: ${id}`
			}
		}

		if (existing.status !== ACTION_STATUS_ENUM.AWAITING_CLARIFICATION) {
			return {
				ok: false,
				stage: "validation",
				error: `Record ${id} is in status "${existing.status}" and is not awaiting clarification.`
			};
		}

		const timestamp = now();
		const updatedHistory: ClarificationMessage[] = [
			...existing.clarificationHistory,
			{ role: "user", text: replyText, timestamp }
		];

		const mergedText = buildMergedFeedbackText(existing.input.text, updatedHistory);
		const mergeSignal: CustomerFeedbackSignal = {
			...existing.input,
			text: mergedText
		}

		const context = deps.retriever
			? await deps.retriever.retrieve(`${existing.input.text} ${replyText}`, retrieverLimit)
			: undefined;

		const triageResult = await deps.triageFeedback(mergeSignal, context);
		if (!triageResult.ok) {
			return {
				ok: false,
				stage: "triage",
				error: triageResult.error
			}
		}

		const decision = routingDecision(mergeSignal, triageResult.data);
		const outcome = executeAction(decision);

		if (outcome.status === ACTION_STATUS_ENUM.AWAITING_CLARIFICATION) {
			const questionText = formatFollowUpQuestions(
				"followUpQuestions" in outcome.execution ? outcome.execution.followUpQuestions : undefined
			)

			if (questionText) {
				updatedHistory.push({
					role: "assistant",
					text: questionText,
					timestamp: now()
				})
			}
		}

		const recordCandidate: FeedbackRecord = {
			...existing,
			updatedAt: now(),
			status: outcome.status,
			input: existing.input,
			triage: triageResult.data,
			decision,
			execution: outcome.execution,
			retrievedContextIds: context?.map((c) => c.id) ?? [],
			clarificationHistory: updatedHistory,
			turnCount: existing.turnCount + 1
		}

		const parsedRecord = FeedbackRecordSchema.safeParse(recordCandidate);
		if (!parsedRecord.success) {
			return {
				ok: false,
				stage: "persistence",
				error: parsedRecord.error.issues.map(err => err.message).join("; ") ?? parsedRecord.error.message
			}
		}

		await deps.repository.save(parsedRecord.data);
		return {
			ok: true,
			record: parsedRecord.data
		}
	}

	return { run, submitClarification }
}