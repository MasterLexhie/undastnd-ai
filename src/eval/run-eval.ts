import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createFeedbackPipeline } from "../pipeline";
import { LocalDocRetriever } from "../retrieval/localDocRetriever";
import { JsonFeedbackRepository } from "../storage/repository";
import { triageCustomerFeedback } from "../services/triage";
import { EVAL_DATASET, type EvalCase } from "./dataset";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const docsDir = path.resolve(__dirname, "../examples/demo-docs");

interface CaseScore {
	id: string;
	ok: boolean;
	error?: string;
	checks: {
		category: boolean;
		urgency: boolean;
		needsClarification: boolean;
		action: boolean;
		rag: boolean;
	};
	mismatches: string[];
}

function evaluateRecord(
	evalCase: EvalCase,
	record: {
		triage: { category: string; urgency: string; needsClarification: boolean };
		decision: { action: string };
		retrievedContextIds?: string[];
	}
): CaseScore {
	const { expected } = evalCase;
	const retrievedContextIds = record.retrievedContextIds ?? [];
	const mismatches: string[] = [];

	const category = record.triage.category === expected.category;
	if (!category) {
		mismatches.push(`category: expected "${expected.category}", got "${record.triage.category}"`);
	}

	const urgency = record.triage.urgency === expected.urgency;
	if (!urgency) {
		mismatches.push(`urgency: expected "${expected.urgency}", got "${record.triage.urgency}"`);
	}

	const needsClarification = record.triage.needsClarification === expected.needsClarification;
	if (!needsClarification) {
		mismatches.push(
			`needsClarification: expected ${expected.needsClarification}, got ${record.triage.needsClarification}`
		);
	}

	const action = record.decision.action === expected.action;
	if (!action) {
		mismatches.push(`action: expected "${expected.action}", got "${record.decision.action}"`);
	}

	let rag = true;
	if (expected.expectNoContext && retrievedContextIds.length > 0) {
		rag = false;
		mismatches.push(`rag: expected no context, got [${retrievedContextIds.join(", ")}]`);
	} else if (expected.expectedContextIds && expected.expectedContextIds.length > 0) {
		const matched = expected.expectedContextIds.some((id) =>
			retrievedContextIds.includes(id)
		);
		if (!matched) {
			rag = false;
			mismatches.push(
				`rag: expected one of [${expected.expectedContextIds.join(", ")}], got [${retrievedContextIds.join(", ")}]`
			);
		}
	}

	return {
		id: evalCase.id,
		ok: category && urgency && needsClarification && action && rag,
		checks: { category, urgency, needsClarification, action, rag },
		mismatches,
	};
}

async function runEval() {
	const repo = new JsonFeedbackRepository(
		path.resolve(process.cwd(), "tmp/eval-records.json")
	);
	const retriever = new LocalDocRetriever({ docsDir, minScore: 0.20 });
	const pipeline = createFeedbackPipeline({
		repository: repo,
		triageFeedback: triageCustomerFeedback,
		retriever,
		retrieverLimit: 3,
	});

	console.log(`=== Running Eval Suite (${EVAL_DATASET.length} cases) ===\n`);

	const results: CaseScore[] = [];

	for (const evalCase of EVAL_DATASET) {
		const outcome = await pipeline.run(evalCase.input);

		if (!outcome.ok) {
			results.push({
				id: evalCase.id,
				ok: false,
				error: `[${outcome.stage}] ${outcome.error}`,
				checks: {
					category: false,
					urgency: false,
					needsClarification: false,
					action: false,
					rag: false,
				},
				mismatches: [`pipeline failed at ${outcome.stage}: ${outcome.error}`],
			});
			console.log(`FAIL ${evalCase.id} — pipeline error (${outcome.stage})`);
			continue;
		}

		const score = evaluateRecord(evalCase, outcome.record);
		results.push(score);

		const badge = score.ok ? "PASS" : "FAIL";
		console.log(`${badge} ${evalCase.id} — ${evalCase.description}`);
		for (const m of score.mismatches) {
			console.log(`     ↳ ${m}`);
		}
	}

	const total = results.length;
	const pct = (n: number) => `${Math.round((n / total) * 100)}% (${n}/${total})`;

	const catHits = results.filter((r) => r.checks.category).length;
	const urgHits = results.filter((r) => r.checks.urgency).length;
	const clarHits = results.filter((r) => r.checks.needsClarification).length;
	const actHits = results.filter((r) => r.checks.action).length;
	const ragHits = results.filter((r) => r.checks.rag).length;
	const fullPass = results.filter((r) => r.ok).length;

	console.log("\n=== Summary ===");
	console.log(`Overall exact match : ${pct(fullPass)}`);
	console.log(`Category accuracy   : ${pct(catHits)}`);
	console.log(`Urgency accuracy    : ${pct(urgHits)}`);
	console.log(`Clarification flag  : ${pct(clarHits)}`);
	console.log(`Deterministic route : ${pct(actHits)}`);
	console.log(`RAG retrieval check : ${pct(ragHits)}`);
}

runEval().catch((err) => {
	console.error("Eval suite crashed:", err);
	process.exit(1);
});