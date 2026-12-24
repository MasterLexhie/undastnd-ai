import { z } from "zod";
import { TriageErrorKind } from "../services/triage";

//ENUMS
const FeedbackSourceEnum = z.enum(["form", "ticket", "chat", "review", "support_email", "in_app", "chat", "other"])
const FeedbackCategoryEnum = z.enum(["bug", "feature_request", "billing", "onboarding", "praise", "other"])
const UrgencyLevelEnum = z.enum(["low", "medium", "high", "critical"])
const SentimentEnum = z.enum(["frustrated", "neutral", "positive"])
export const ACTION_ENUM = {
	ESCALATE_TO_HUMAN: "escalate_to_human",
	REQUEST_CLARIFICATION: "request_clarification",
	ROUTE_TO_QUEUE: "route_to_queue",
	LOG_FEEDBACK: "log_feedback"
}
const RouteActionEnum = z.enum(ACTION_ENUM);

export const CustomerFeedbackSignalSchema = z.object({
	id: z.string().optional(),
	source: FeedbackSourceEnum.optional(),
	text: z.string().trim().min(1, "Feedback text cannot be empty")
});

export const TriageSignalSchema = z.object({
	category: FeedbackCategoryEnum,
	urgency: UrgencyLevelEnum,
	sentiment: SentimentEnum,
	summary: z.string(),
	nextStep: z.string(),
	needsClarification: z.boolean()
})

export const RoutingDecisionSchema = z.object({
	needsClarification: z.boolean(),
	action: RouteActionEnum,
	reason: z.string().optional(),
	metadata: z.object({
		...CustomerFeedbackSignalSchema.shape,
		...TriageSignalSchema.shape
	})
})

export type CustomerFeedbackSignal = z.infer<typeof CustomerFeedbackSignalSchema>;
export type TriageSignal = z.infer<typeof TriageSignalSchema>;
export type RoutingDecision = z.infer<typeof RoutingDecisionSchema>;
export type RouteAction = z.infer<typeof RouteActionEnum>;
// export type FeedbackSource = z.infer<typeof FeedbackSourceEnum>;
// export type FeedbackCategory = z.infer<typeof FeedbackCategoryEnum>;
// export type UrgencyLevel = z.infer<typeof UrgencyLevelEnum>;
// export type Sentiment = z.infer<typeof SentimentEnum>;

export type TriageResult = { ok: true; data: TriageSignal; meta?: { errorKind?: TriageErrorKind } } | {
	ok: false;
	error: string;
	errorKind?: TriageErrorKind;
	retryable?: boolean;
	statusCode?: number
};

