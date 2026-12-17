import { ACTION_ENUM, type RouteAction, type RoutingDecision } from "../schema/signal";
import { ACTION_STATUS_ENUM, type ActionExecutionResult, type TicketStatus } from "../schema/record";

export type ActionOutcome = {
	status: TicketStatus;
	execution: ActionExecutionResult;
}

type ActionHandler = (decision: RoutingDecision) => ActionOutcome;

const QUEUE_BY_CATEGORY: Record<string, string> = {
	billing: "finance-ops",
	bug: "tier-2-eng",
	onboarding: "customer-success",
	feature_request: "product-triage",
	other: "general-support"
};

const CLARIFICATION_QUESTIONS: Record<string, string[]> = {
	bug: [
		"What exact steps trigger the issue?",
		"Which browser, OS, or app version are you using?",
		"Do you see a specific error message or screenshot you can share?"
	],
	billing: [
		"Which invoice date or transaction ID is affected?",
		"Are you seeing a duplicate charge or an unexpected amount?"
	],
	onboarding: [
		"Which step in the setup flow are you stuck on?",
		"Are you setting up a personal account or a team workspace?"
	],
	default: [
		"Could you share a bit more detail about what you were trying to do?",
		"What outcome were you expecting?"
	]
};

export function handleEscalate(decision: RoutingDecision): ActionOutcome {
	const { urgency, category, summary, nextStep } = decision.metadata;
	const INFO_GAP_TEXT: string = " [INFO GAP: clarify missing details before responding]";
	const missingInfoFlag = decision.needsClarification ? INFO_GAP_TEXT : "";

	return {
		status: ACTION_STATUS_ENUM.ESCALATED,
		execution: {
			handler: ACTION_ENUM.ESCALATE_TO_HUMAN,
			executedAt: new Date().toISOString(),
			outputMessage: `URGENT (${urgency.toUpperCase()} | ${category}): ${summary}. Recommended next step: ${nextStep}.${missingInfoFlag}`,
			assignedQueue: "human-escalation"
		}
	}
}

export function handleClarification(decision: RoutingDecision): ActionOutcome {
	const { category } = decision.metadata;
	const followUpQuestions = CLARIFICATION_QUESTIONS[category] ?? CLARIFICATION_QUESTIONS.default;

	return {
		status: ACTION_STATUS_ENUM.AWAITING_CLARIFICATION,
		execution: {
			handler: ACTION_ENUM.REQUEST_CLARIFICATION,
			executedAt: new Date().toISOString(),
			outputMessage: `Paused routing pending customer details for ${category} report.`,
			followUpQuestions
		}
	}
}

export function handleQueue(decision: RoutingDecision): ActionOutcome {
	const { category, summary } = decision.metadata;
	const assignedQueue = QUEUE_BY_CATEGORY[category] ?? "general-support";

	return {
		status: ACTION_STATUS_ENUM.QUEUED,
		execution: {
			handler: ACTION_ENUM.ROUTE_TO_QUEUE,
			executedAt: new Date().toISOString(),
			outputMessage: `Queued in ${assignedQueue}: ${summary}`,
			assignedQueue
		}
	}
}

export function handleLog(decision: RoutingDecision): ActionOutcome {
	const { category, sentiment, summary } = decision.metadata;

	return {
		status: ACTION_STATUS_ENUM.LOGGED,
		execution: {
			handler: ACTION_ENUM.LOG_FEEDBACK,
			executedAt: new Date().toISOString(),
			outputMessage: `Logged (${category} | ${sentiment}): ${summary}`
		}
	}
}

export const actionHandlers: Record<RouteAction, ActionHandler> = {
	[ACTION_ENUM.ESCALATE_TO_HUMAN]: handleEscalate,
	[ACTION_ENUM.REQUEST_CLARIFICATION]: handleClarification,
	[ACTION_ENUM.ROUTE_TO_QUEUE]: handleQueue,
	[ACTION_ENUM.LOG_FEEDBACK]: handleLog
};

export function executeAction(decision: RoutingDecision): ActionOutcome {
	const handler = actionHandlers[decision.action];

	if (!handler) {
		throw new Error(`No action handler registered for action: ${decision.action}`);
	}

	return handler(decision)
}