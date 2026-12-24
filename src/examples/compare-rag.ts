import "dotenv/config";
import path from "node:path";
// import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url"
import { createFeedbackPipeline } from "../pipeline";
import { LocalDocRetriever } from "../retrieval/localDocRetriever";
import { JsonFeedbackRepository } from "../storage/repository";
import { triageCustomerFeedback } from "../services/triage";


const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SAMPLE_FEEDBACK = [
	{
		id: "fb-csv-504",
		source: "support_email",
		text: "When I try to export a 15,000-row report to CSV, it hangs and fails with a 504 Request timed out error."
	},
	{
		id: "fb-onboarding",
		source: "in_app",
		text: "I invited my teammates right after signing up, and now they just see an empty dashboard."
	},
	{
		id: "fb-billing-dup",
		source: "support_email",
		text: "I was charged twice on my credit card this month for my subscription. Can you refund or credit me?"
	},
	{
		id: "fb-vague",
		source: "chat",
		text: "It doesn't work."
	}
];

async function runComparison() {
	const docsDir = path.resolve(__dirname, "demo-docs");

	// 1. Baseline pipeline (no retriever)
	const baselineRepo = new JsonFeedbackRepository(
		path.resolve(process.cwd(), "tmp/baseline-records.json")
	);
	const baselinePipeline = createFeedbackPipeline({
		repository: baselineRepo,
		triageFeedback: triageCustomerFeedback
	});

	// 2. RAG pipeline (with LocalDocRetriever)
	const ragRepo = new JsonFeedbackRepository(
		path.resolve(process.cwd(), "tmp/rag-records.json")
	);
	const retriever = new LocalDocRetriever({ docsDir, minScore: 0.18 });
	const ragPipeline = createFeedbackPipeline({
		repository: ragRepo,
		triageFeedback: triageCustomerFeedback,
		retriever,
		retrieverLimit: 3
	});

	console.log("=== Substep 2.7: Baseline vs. LocalDocRetriever Comparison ===\n");

	for (const item of SAMPLE_FEEDBACK) {
		console.log(`--- [${item.id}] "${item.text}" ---`);

		const [retrieved, baselineRes, ragRes] = await Promise.all([
			retriever.retrieve(item.text, 3),
			baselinePipeline.run(item),
			ragPipeline.run(item)
		]);

		console.log(
			"Retrieved Chunks:",
			retrieved.length > 0
				? retrieved.map((c) => `${c.id} (${(c.score ?? 0).toFixed(2)})`).join(", ")
				: "none"
		);

		if (baselineRes.ok) {
			console.log("Baseline ->", JSON.stringify(baselineRes.record, null, 2));
		} else {
			console.log("Baseline ERROR ->", baselineRes.error);
		}

		if (ragRes.ok) {
			console.log("With RAG ->", JSON.stringify(ragRes.record, null, 2));
		} else {
			console.log("With RAG ERROR ->", ragRes.error);
		}

		console.log("\n");
	}
}

runComparison().catch((err) => {
	console.error("Comparison failed:", err);
	process.exit(1);
});