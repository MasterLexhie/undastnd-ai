import { APICallError, NoObjectGeneratedError, generateText, Output } from "ai"
import { google } from '@ai-sdk/google';
import {
	CustomerFeedbackSignalSchema,
	TriageSignalSchema,
	type CustomerFeedbackSignal,
	type TriageResult
} from "../schema/signal";
import { GROUNDING_RULE, TRIAGE_PROMPT } from "../data/prompt";
import type { KnowledgeChunk } from "../schema/context";

interface RetryErrorLike extends Error {
	errors: unknown[];
	lastError?: unknown;
}

function isRetryError(error: unknown): error is RetryErrorLike {
	return (
		error instanceof Error &&
		(error.name === "AI_RetryError" || "lastError" in error) &&
		Array.isArray((error as RetryErrorLike).errors)
	);
}

export type TriageErrorKind =
	| "timeout"
	| "retries_exhausted"
	| "api_error"
	| "schema_error"
	| "unknown";

export interface ClassifiedTriageError {
	kind: TriageErrorKind;
	retryable: boolean;
	statusCode?: number;
	message: string;
}

function isTimeoutError(error: unknown): boolean {
	if (error instanceof DOMException && error.name === "TimeoutError") {
		return true;
	}
	if (error instanceof Error && error.name === "TimeoutError") {
		return true;
	}
	if (isRetryError(error) && error.lastError) {
		return isTimeoutError(error.lastError);
	}
	return false;
}

export function classifyTriageError(error: unknown): ClassifiedTriageError {
	if (isTimeoutError(error)) {
		return {
			kind: "timeout",
			retryable: true,
			message: "Triage request timed out before receiving a response."
		};
	}

	if (isRetryError(error)) {
		const lastStatus = APICallError.isInstance(error.lastError)
			? error.lastError.statusCode
			: undefined;
		return {
			kind: "retries_exhausted",
			retryable: false,
			statusCode: lastStatus,
			message: `Triage failed after ${error.errors.length} attempts: ${
				error.lastError instanceof Error ? error.lastError.message : error.message
			}`
		};
	}

	if (APICallError.isInstance(error)) {
		return {
			kind: "api_error",
			retryable: error.isRetryable,
			statusCode: error.statusCode,
			message: `Provider API error${error.statusCode ? ` (${error.statusCode})` : ""}: ${error.message}`
		};
	}

	if (NoObjectGeneratedError.isInstance(error)) {
		return {
			kind: "schema_error",
			retryable: false,
			message: `Model output failed schema validation: ${error.message}`
		};
	}

	return {
		kind: "unknown",
		retryable: false,
		message: error instanceof Error ? error.message : String(error)
	};
}

function formatContextBlock(context?: KnowledgeChunk[]): string {
	if (!context || context.length === 0) return "";

	const formatted = context.map((chunk, index) => {
		const label = chunk.title ? `${chunk.title} (${chunk.id})` : chunk.id;

		return `[${index + 1}] ${label} [${chunk.source}] \n${chunk.content}`;
	}).join("\n\n");

	return `\nRelevant Context (use only if directly applicable; do not invent policies or facts not supported below):\n${formatted}`;
}

export interface TriageOptions {
	maxRetries?: number;
	timeoutMs?: number;
}

export async function triageCustomerFeedback(
	input: CustomerFeedbackSignal,
	context?: KnowledgeChunk[],
	options: TriageOptions = {},
): Promise<TriageResult> {
	const maxRetries = options.maxRetries ?? 2;
	const timeoutMs = options.timeoutMs ?? 15_000;

	const contextBlock = formatContextBlock(context);
	const parsedInput = CustomerFeedbackSignalSchema.safeParse(input);
	if (!parsedInput.success) {
		return {
			ok: false,
			error: parsedInput.error.issues.map((i) => i.message).join("; ") || "Invalid feedback input"
		};
	}
	const { text, source, id } = parsedInput.data;
	const model = google('gemini-3.5-flash-lite');
	const prompt =
		[
			id ? `ID: ${id}` : null,
			source ? `Source: ${source}` : null,
			`Feedback:\n${text}`,
			contextBlock ? contextBlock : null
		]
			.filter(Boolean)
			.join("\n")

	try {
		const { output } = await generateText({
			model,
			output: Output.object({ schema: TriageSignalSchema }),
			instructions: `${TRIAGE_PROMPT} ${GROUNDING_RULE}`,
			prompt,
			maxRetries,
			abortSignal: AbortSignal.timeout(timeoutMs)
		});

		return {
			ok: true,
			data: output
		};
	} catch (error) {
		const classified = classifyTriageError(error);
		return {
			ok: false,
			error: classified.message,
			errorKind: classified.kind,
			retryable: classified.retryable,
			statusCode: classified.statusCode,
		};
	}
}
