export type Block =
	| { type: 'heading'; level: 1 | 2 | 3; text: string }
	| { type: 'paragraph'; text: string; align?: 'left' | 'center' | 'right' | 'justify' }
	| { type: 'list'; ordered?: boolean; items: string[] }
	| { type: 'table'; rows: string[][]; header?: boolean }
	| { type: 'quote'; text: string }
	| { type: 'pagebreak' };
export interface DocModel { title: string; author?: string; accent?: string; blocks: Block[] }
export interface SheetModel { name: string; rows: string[][]; widths?: number[]; freeze?: boolean }
export interface BookModel { title: string; accent?: string; sheets: SheetModel[] }
export interface ChartData { kind: 'bar' | 'hbar' | 'line' | 'pie' | 'donut'; title?: string; labels: string[]; series: { name: string; values: number[] }[] }
export interface TextPara { text: string; size: number; bold?: boolean; italic?: boolean; underline?: boolean; color?: string; bullet?: boolean; align?: 'l' | 'c' | 'r' | 'j'; font?: string }
interface Box { id: string; x: number; y: number; w: number; h: number; rot?: number; name?: string }
export type El =
	| (Box & { type: 'text'; paras: TextPara[]; anchor?: 't' | 'm' | 'b'; fill?: string; stroke?: string })
	| (Box & { type: 'rect'; fill: string; radius?: boolean; ellipse?: boolean; geom?: string; adj?: number[]; stroke?: string; strokeW?: number; dash?: boolean; opacity?: number; flipH?: boolean; flipV?: boolean; arrow?: 'none' | 'end' | 'both' })
	| (Box & { type: 'table'; rows: string[][]; color: string; size?: number })
	| (Box & { type: 'chart'; chart: ChartData; color: string })
	| (Box & { type: 'img'; src: string; geom?: string });
export interface SlideModel { bg: string; els: El[]; notes?: string }
export interface DeckModel { title: string; accent: string; slides: SlideModel[] }
/** What the slides editor stores in IndexedDB */
export interface DeckContent { v: 2; accent: string; slides: SlideModel[] }
export interface SlideSpec {
	layout?: 'title' | 'section' | 'bullets' | 'two' | 'table' | 'chart' | 'quote' | 'stats';
	title: string; subtitle?: string; bullets?: string[]; right?: string[]; table?: string[][];
	chart?: ChartData; stats?: { value: string; label: string }[]; notes?: string;
}
export interface DeckSpec { title: string; accent?: string; slides: SlideSpec[] }
