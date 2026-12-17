import { APICallError, NoObjectGeneratedError, RetryError, generateText, Output } from "ai"
import { google } from '@ai-sdk/google';
import {
	CustomerFeedbackSignalSchema,
	TriageSignalSchema,
	type CustomerFeedbackSignal,
	type TriageResult
} from "../schema/signal";
import { TRIAGE_PROMPT } from "../data/prompt";

// const TRIAGE_TIMEOUT_MS = 15_000;
// const TRIAGE_MAX_RETRIES = 2;

export async function triageCustomerFeedback(input: CustomerFeedbackSignal): Promise<TriageResult> {
	try {
		const parsedInput = CustomerFeedbackSignalSchema.safeParse(input);

		if (!parsedInput.success) {
			return {
				ok: false,
				error: parsedInput.error.issues.map((i) => i.message).join("; ") ?? "Invalid feedback input"
			};
		}

		const { text, source, id } = parsedInput.data;
		const model = google('gemini-3.5-flash-lite');
		const prompt =
			[
				id ? `ID: ${id}` : null,
				source ? `Source: ${source}` : null,
				`Feedback:\n${text}`
			]
				.filter(Boolean)
				.join("\n")


		const { output } = await generateText({
			model,
			output: Output.object({ schema: TriageSignalSchema }),
			instructions: TRIAGE_PROMPT,
			prompt,
		});

		return {
			ok: true,
			data: output,
		};
	} catch (err) {
		// TODO: Refine error handling (API errors, schema validation failures, retries).
		return { ok: false, error: err instanceof Error ? err.message : String(err) };
	}
}
