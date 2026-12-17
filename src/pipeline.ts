import * as crypto from "node:crypto";
import { executeAction } from './actions/handlers';
import { FeedbackRecordSchema, type FeedbackRecord, ActionExecutionResultSchema } from "./schema/record";
import {
	type CustomerFeedbackSignal,
	CustomerFeedbackSignalSchema,
	RoutingDecisionSchema,
	type TriageSignal,
	TriageSignalSchema
} from "./schema/signal";
import { routingDecision } from "./services/router";
import { FeedbackRepository } from "./storage/repository";

export type PipelineStage = "validation" | "triage" | "routing" | "action" | "persistence";
export type PipelineResult = { ok: true; record: FeedbackRecord } | { ok: false; stage: PipelineStage; error: string };

export type TriageFn = (input: CustomerFeedbackSignal) => Promise<{ ok: true; data: TriageSignal } | { ok: false; error: string }>;

export interface PipelineDependencies {
	repository: FeedbackRepository;
	triageFeedback: TriageFn;
	now?: () => string;
	createId?: () => string;
}

/*
* Pipeline is responsible for handling all caller handling, logging and future eval assertions much cleaner
* */

export function createFeedbackPipeline(deps: PipelineDependencies) {
	const now = () => deps.now ?? (() => new Date().toISOString());
	const createId = deps.createId ?? (() => crypto.randomUUID())

	return async function runFeedbackPipeline(rawInput: unknown): Promise<PipelineResult> {
		const parseInput = CustomerFeedbackSignalSchema.safeParse(rawInput);

		if (!parseInput.success) {
			return {
				ok: false,
				stage: "validation",
				error: parseInput.error.issues.map(err => err.message).join("; ") ?? parseInput.error.message
			}
		}

		const normalizedInput = { ...parseInput.data, id: parseInput.data.id ?? createId() };

		const triageResult = await deps.triageFeedback(normalizedInput);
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

		const recordCandidate: FeedbackRecord = {
			id: normalizedInput.id,
			createdAt: existing?.createdAt ?? timestamp(),
			updatedAt: timestamp(),
			status: outcome.status,
			input: normalizedInput,
			triage: triageResult.data,
			decision,
			execution: outcome.execution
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
}