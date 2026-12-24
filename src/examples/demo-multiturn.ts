import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createFeedbackPipeline } from "../pipeline";
import { LocalDocRetriever } from "../retrieval/localDocRetriever";
import { JsonFeedbackRepository } from "../storage/repository";
import { triageCustomerFeedback } from "../services/triage";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const docsDir = path.resolve(__dirname, "demo-docs");

async function runMultiTurnDemo() {
	const repo = new JsonFeedbackRepository(
		path.resolve(process.cwd(), "tmp/multiturn-records.json")
	);
	const retriever = new LocalDocRetriever({ docsDir, minScore: 0.12 });
	const pipeline = createFeedbackPipeline({
		repository: repo,
		triageFeedback: triageCustomerFeedback,
		retriever,
		retrieverLimit: 3,
	});

	console.log("=== Substep 3.5: Multi-Turn Clarification Demo ===\n");

	// --- Turn 1: Vague initial feedback ---
	console.log('--- Turn 1: Submitting "It doesn\'t work." ---');
	const turn1 = await pipeline.run({
		id: "fb-multiturn-demo",
		source: "chat",
		text: "It doesn't work.",
	});

	if (!turn1.ok) {
		console.error("Turn 1 failed:", turn1.stage, turn1.error);
		return;
	}

	console.log("Status:", turn1.record.status);
	console.log("turnCount:", turn1.record.turnCount);
	console.log("retrievedContextIds:", turn1.record.retrievedContextIds);
	console.log("clarificationHistory:", JSON.stringify(turn1.record.clarificationHistory, null, 2));
	console.log("nextStep:", turn1.record.triage.nextStep);
	console.log();

	// --- Turn 2: User replies with specific details ---
	const reply =
		"Sorry—when I try to export a 15,000-row report to CSV, it hangs and fails with a 504 Request timed out error.";
	console.log(`--- Turn 2: Replying with "${reply}" ---`);

	const turn2 = await pipeline.submitClarification(turn1.record.id, reply);

	if (!turn2.ok) {
		console.error("Turn 2 failed:", turn2.stage, turn2.error);
		return;
	}

	console.log("Status:", turn2.record.status);
	console.log("turnCount:", turn2.record.turnCount);
	console.log("Original input preserved:", JSON.stringify(turn2.record.input.text));
	console.log("retrievedContextIds:", turn2.record.retrievedContextIds);
	console.log("clarificationHistory:", JSON.stringify(turn2.record.clarificationHistory, null, 2));
	console.log("nextStep:", turn2.record.triage.nextStep);
	console.log("assignedQueue:", turn2.record.execution?.assignedQueue);
	console.log();

	// --- Guardrail Check: Replying again to a non-awaiting record ---
	console.log("--- Guardrail Check: Calling submitClarification again ---");
	const turn3 = await pipeline.submitClarification(turn1.record.id, "Thanks!");
	console.log("Result:", turn3);
}

runMultiTurnDemo().catch((err) => {
	console.error("Multi-turn demo failed:", err);
	process.exit(1);
});