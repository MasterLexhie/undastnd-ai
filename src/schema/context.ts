import { z } from "zod";

export const KnowledgeChunkSchema = z.object({
	id: z.string().min(1),
	source: z.enum(["doc", "past_feedback"]),
	title: z.string().optional(),
	content: z.string().min(1),
	score: z.number().optional()
})

export type KnowledgeChunk = z.infer<typeof KnowledgeChunkSchema>;

export interface ContextRetriever {
	retrieve(query: string, limit?: number): Promise<KnowledgeChunk[]>;
}
