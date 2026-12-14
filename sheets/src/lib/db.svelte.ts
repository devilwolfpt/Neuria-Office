import Dexie, { type EntityTable } from 'dexie';

export type OfficeKind = 'doc' | 'sheet' | 'slides';

export interface OfficeFile {
	id: string;
	kind: OfficeKind;
	title: string;
	content: unknown;
	created: number;
	modified: number;
}

export interface SheetContent {
	cells: Record<string, string>;
}
export interface Slide {
	title: string;
	bullets: string[];
}
export interface SlidesContent {
	slides: Slide[];
}

export const KINDS: Record<
	OfficeKind,
	{ label: string; newLabel: string; icon: string; color: string; ext: string }
> = {
	doc: {
		label: 'Documento',
		newLabel: 'Novo documento',
		icon: './officify/doc.png',
		color: '#00a2e8',
		ext: 'docx'
	},
	sheet: {
		label: 'Folha de cálculo',
		newLabel: 'Nova folha de cálculo',
		icon: './officify/sheet.png',
		color: '#22b14c',
		ext: 'xlsx'
	},
	slides: {
		label: 'Apresentação',
		newLabel: 'Nova apresentação',
		icon: './officify/slides.png',
		color: '#ff7f27',
		ext: 'pptx'
	}
};

class OfficifyDb extends Dexie {
	files!: EntityTable<OfficeFile, 'id'>;
	constructor() {
		super('Officify');
		this.version(1).stores({ files: 'id,kind,modified' });
	}
}
const db = new OfficifyDb();

function defaultContent(kind: OfficeKind): unknown {
	if (kind === 'doc') return '<h1>Documento sem título</h1><p><br></p>';
	if (kind === 'sheet') return { cells: {} } satisfies SheetContent;
	return {
		slides: [{ title: 'Título da apresentação', bullets: ['Subtítulo'] }]
	} satisfies SlidesContent;
}

class OfficeFiles {
	list = $state<OfficeFile[]>([]);
	loaded = $state(false);

	async refresh() {
		this.list = await db.files.orderBy('modified').reverse().toArray();
		this.loaded = true;
	}
	async create(kind: OfficeKind, title?: string, content?: unknown) {
		const now = Date.now();
		const file: OfficeFile = {
			id: crypto.randomUUID(),
			kind,
			title: title ?? `${KINDS[kind].label} sem título`,
			content: content ?? defaultContent(kind),
			created: now,
			modified: now
		};
		await db.files.add(file);
		await this.refresh();
		return file;
	}
	async upsert(file: OfficeFile) {
		await db.files.put(file);
		await this.refresh();
		return file;
	}
	get(id: string) {
		return db.files.get(id);
	}
	async save(id: string, patch: Partial<Pick<OfficeFile, 'title' | 'content'>>) {
		await db.files.update(id, { ...patch, modified: Date.now() });
		await this.refresh();
	}
	async remove(id: string) {
		await db.files.delete(id);
		await this.refresh();
	}
	async exportAll() {
		return JSON.stringify({ app: 'Officify', version: 1, files: await db.files.toArray() });
	}
	async importAll(json: string) {
		const data = JSON.parse(json);
		if (data?.app !== 'Officify' || !Array.isArray(data.files)) throw new Error('Ficheiro de cópia inválido');
		await db.files.bulkPut(data.files);
		await this.refresh();
		return data.files.length as number;
	}
}

export const officeFiles = new OfficeFiles();

export function openPath(f: Pick<OfficeFile, 'kind' | 'id'>) {
	return `#/${f.id}`;
}

export function formatDate(ts: number) {
	return new Date(ts).toLocaleDateString('pt-PT', {
		day: '2-digit',
		month: '2-digit',
		year: 'numeric'
	});
}
