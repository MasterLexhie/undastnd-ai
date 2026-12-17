import "dotenv/config";
import { sampleFeedback } from "./data/samples";
import { createFeedbackPipeline } from "./pipeline";
import { JsonFeedbackRepository } from "./storage/repository";
import { triageCustomerFeedback } from "./services/triage";

async function main() {
	const repository = new JsonFeedbackRepository()
	const deps = {
		repository,
		triageFeedback: triageCustomerFeedback
	}
	const runFeedbackPipeline = createFeedbackPipeline(deps);

	// @ts-ignore
	for (const item of sampleFeedback) {
		const result = await runFeedbackPipeline(item);

		if (!result.ok) {
			console.warn(`[FAILED @ ${result.stage}] ${result.error}`);
			continue;
		}

		const { id, status, decision, execution } = result.record;

		console.log(
			`[OK] id=${id} | status=${status} | action=${decision.action} | msg="${execution?.outputMessage ?? ""}"`
		);
	}

	const persisted = await repository.listAll();
	console.log(`\nTotal persisted records in store: ${persisted.length}`);
	console.log(
		"Statuses:",
		persisted.map((r) => ({ id: r.id, status: r.status, updatedAt: r.updatedAt }))
	);

}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
