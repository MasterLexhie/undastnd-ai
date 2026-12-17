import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { FeedbackRecordSchema, type FeedbackRecord, type TicketStatus } from "../schema/record";

export interface FeedbackRepository {
	save(record: FeedbackRecord): Promise<void>;

	findById(id: string): Promise<FeedbackRecord | null>;

	listByStatus(status: TicketStatus): Promise<FeedbackRecord[]>;

	listAll(): Promise<FeedbackRecord[]>;
}


export class JsonFeedbackRepository implements FeedbackRepository {
	private readonly filePath: string;

	constructor(filePath = path.resolve(process.cwd(), "data/records.json")) {
		this.filePath = filePath;
	};

	private async readAll(): Promise<FeedbackRecord[]> {
		try {
			const raw = await readFile(this.filePath, "utf-8");
			const parsed = JSON.parse(raw);
			return FeedbackRecordSchema.array().parse(parsed);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") {
				return [];
			}
			throw error;
		}
	}

	private async writeAll(records: FeedbackRecord[]): Promise<void> {
		await mkdir(path.dirname(this.filePath), { recursive: true });
		await writeFile(this.filePath, JSON.stringify(records, null, 2), "utf8");
	}

	// save() is basically an UPSERT
	async save(record: FeedbackRecord): Promise<void> {
		const validated = FeedbackRecordSchema.parse(record);
		const records = await this.readAll();
		const existingIndex = records.findIndex((item) => item.id === validated.id);

		if (existingIndex >= 0) {
			records[existingIndex] = validated;
		} else {
			records.push(validated);
		}

		await this.writeAll(records);

	}

	async findById(id: string): Promise<FeedbackRecord | null> {
		const records = await this.readAll();
		return records.find((item) => item.id === id) ?? null;
	}

	async listByStatus(status: TicketStatus): Promise<FeedbackRecord[]> {
		const records = await this.readAll();
		return records.filter((item) => item.id === status);
	}

	async listAll(): Promise<FeedbackRecord[]> {
		return this.readAll();
	}
}