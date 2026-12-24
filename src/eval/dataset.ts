import type { CustomerFeedbackSignal } from "../schema/signal";

export interface EvalCase {
	id: string;
	description: string;
	input: CustomerFeedbackSignal;
	expected: {
		category: string;
		urgency: string;
		needsClarification: boolean;
		action: "route_to_queue" | "escalate_to_human" | "request_clarification" | "log_feedback";
		expectedContextIds?: string[];
		expectNoContext?: boolean;
	};
}

export const EVAL_DATASET: EvalCase[] = [
	{
		id: "eval-csv-504",
		description: "Known RAG case: >10k row CSV export 504 timeout",
		input: {
			id: "eval-csv-504",
			source: "support_email",
			text: "When I try to export a 15,000-row report to CSV, it hangs and fails with a 504 Request timed out error.",
		},
		expected: {
			category: "bug",
			urgency: "medium",
			needsClarification: false,
			action: "route_to_queue",
			expectedContextIds: ["csv-exports#0", "csv-exports#1"],
		},
	},
	{
		id: "eval-onboarding-empty",
		description: "Known RAG case: invited teammates see empty dashboard",
		input: {
			id: "eval-onboarding-empty",
			source: "in_app",
			text: "I invited my teammates right after signing up, and now they just see an empty dashboard.",
		},
		expected: {
			category: "onboarding",
			urgency: "medium",
			needsClarification: false,
			action: "route_to_queue",
			expectedContextIds: ["onboarding#0"],
		},
	},
	{
		id: "eval-billing-dup",
		description: "Critical billing escalation with missing invoice details",
		input: {
			id: "eval-billing-dup",
			source: "support_email",
			text: "I was charged twice on my credit card this month for my subscription. Can you refund or credit me?",
		},
		expected: {
			category: "billing",
			urgency: "critical",
			needsClarification: true,
			action: "escalate_to_human",
			expectedContextIds: ["billing#0"],
		},
	},
	{
		id: "eval-vague-bug",
		description: "Ultra-vague report must request clarification with no context pollution",
		input: {
			id: "eval-vague-bug",
			source: "chat",
			text: "It doesn't work.",
		},
		expected: {
			category: "bug",
			urgency: "medium",
			needsClarification: true,
			action: "request_clarification",
			expectNoContext: true,
		},
	},
	{
		id: "eval-feature-request-calm",
		description: "Non-urgent feature request with calm sentiment",
		input: {
			id: "eval-feature-request-calm",
			source: "in_app",
			text: "Would love a dark mode toggle in workspace settings when your team has time.",
		},
		expected: {
			category: "feature_request",
			urgency: "low",
			needsClarification: false,
			action: "log_feedback",
			expectNoContext: true,
		},
	},
	{
		id: "eval-ambiguous-billing-vs-bug",
		description: "Tricky mixed signal: payment button fails during checkout",
		input: {
			id: "eval-ambiguous-billing-vs-bug",
			source: "support_email",
			text: "Every time I click Upgrade to Pro, nothing happens and no charge goes through.",
		},
		expected: {
			category: "bug",
			urgency: "high",
			needsClarification: true,
			action: "escalate_to_human",
		},
	},
];