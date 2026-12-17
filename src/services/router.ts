import {
	ACTION_ENUM,
	type CustomerFeedbackSignal,
	type RouteAction,
	type RoutingDecision,
	type TriageSignal
} from '../schema/signal';

export function routingDecision(customerInput: CustomerFeedbackSignal, triageInput: TriageSignal): RoutingDecision {
	let action: RouteAction;

	if (triageInput.urgency === 'critical' || triageInput.urgency === 'high') {
		action = ACTION_ENUM.ESCALATE_TO_HUMAN
	} else if (triageInput.needsClarification) {
		action = ACTION_ENUM.REQUEST_CLARIFICATION
	} else if (triageInput.sentiment === "frustrated" || (triageInput.urgency === 'medium' && triageInput.sentiment === 'neutral')) {
		action = ACTION_ENUM.ROUTE_TO_QUEUE
	} else {
		action = ACTION_ENUM.LOG_FEEDBACK
	}


	return {
		action,
		needsClarification: triageInput.needsClarification,
		reason: triageInput.summary,
		metadata: { ...customerInput, ...triageInput }
	}
}