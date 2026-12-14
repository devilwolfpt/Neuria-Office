<script lang="ts">
	import ChartSvg from './ChartSvg.svelte';
	import { SH, SW } from './editor';
	import { shapePath } from './formats/shapes';
	import type { El, SlideModel } from './formats/model';

	interface Props {
		slide: SlideModel;
		/** pixels per slide unit (1000 units = slide width) */
		scale?: number;
		editingId?: string | null;
		onpick?: (e: PointerEvent, el: El) => void;
		ondbl?: (el: El) => void;
		onedittext?: (id: string, value: string) => void;
		onendedit?: () => void;
		oncell?: (id: string, r: number, c: number, v: string) => void;
	}
	let { slide, scale = 1, editingId = null, onpick, ondbl, onedittext, onendedit, oncell }: Props = $props();

	const FS = 0.78125; // model font size -> slide units (same size as in the .pptx)
	const hex = (v?: string) => (v ? '#' + v : 'transparent');
	const textOf = (el: Extract<El, { type: 'text' }>) => el.paras.map((p) => p.text).join('\n');
	const justify = (a?: string) => (a === 'c' ? 'center' : a === 'r' ? 'right' : a === 'j' ? 'justify' : 'left');
	const wrapStyle = (el: El) => `left:${el.x}px;top:${el.y}px;width:${el.w}px;height:${el.h}px;${el.rot ? `transform:rotate(${el.rot}deg);` : ''}`;
</script>

<div class="relative overflow-hidden" style="width:{SW * scale}px;height:{SH * scale}px;background:{hex(slide.bg)}">
	<div class="absolute top-0 left-0 origin-top-left" style="width:{SW}px;height:{SH}px;transform:scale({scale});font-family:Calibri,Arial,sans-serif">
		{#each slide.els as el (el.id)}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="absolute select-none"
				data-el={el.id}
				style={wrapStyle(el)}
				onpointerdown={(e) => onpick?.(e, el)}
				ondblclick={() => ondbl?.(el)}
			>
				{#if el.type === 'text'}
					{@const p0 = el.paras[0]}
					{#if editingId === el.id}
						<!-- svelte-ignore a11y_autofocus -->
						<textarea
							autofocus
							class="h-full w-full resize-none bg-transparent p-0 outline-2 outline-dashed outline-blue-500"
							style="font-size:{(p0?.size ?? 20) * FS}px;line-height:1.2;color:{hex(p0?.color ?? '1B2733')};font-weight:{p0?.bold ? 700 : 400};font-style:{p0?.italic ? 'italic' : 'normal'};text-align:{justify(p0?.align)};font-family:{p0?.font ?? 'Calibri'},sans-serif"
							value={textOf(el)}
							oninput={(e) => onedittext?.(el.id, e.currentTarget.value)}
							onblur={() => onendedit?.()}
							onkeydown={(e) => e.key === 'Escape' && onendedit?.()}
						></textarea>
					{:else}
						<div
							class="flex h-full w-full flex-col overflow-hidden"
							style="justify-content:{el.anchor === 'm' ? 'center' : el.anchor === 'b' ? 'flex-end' : 'flex-start'};background:{hex(el.fill)};{el.stroke ? `border:1px solid ${hex(el.stroke)};padding:0 8px;` : ''}"
						>
							{#each el.paras as p, i (i)}
								<div
									style="font-size:{p.size * FS}px;line-height:1.2;color:{hex(p.color ?? '1B2733')};font-weight:{p.bold ? 700 : 400};font-style:{p.italic ? 'italic' : 'normal'};text-decoration:{p.underline ? 'underline' : 'none'};text-align:{justify(p.align)};font-family:{p.font ?? 'Calibri'},sans-serif;white-space:pre-wrap;{p.bullet ? `padding-left:${p.size * FS * 1.1}px;text-indent:-${p.size * FS * 1.1}px;margin-top:${i ? 9 : 0}px` : ''}"
								>{#if p.bullet}<span style="display:inline-block;width:{p.size * FS * 1.1}px;text-indent:0">•</span>{/if}{p.text || ' '}</div>
							{/each}
						</div>
					{/if}
				{:else if el.type === 'rect'}
					{#if el.geom === 'line'}
						{@const sw = el.strokeW ?? 2}
						<svg width={el.w} height={el.h} style="overflow:visible;display:block">
							<defs>
								<marker id="ah-{el.id}" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto-start-reverse" markerUnits="strokeWidth"><path d="M0 0L6 3L0 6Z" fill={hex(el.stroke ?? el.fill)} /></marker>
							</defs>
							<line x1="0" y1={el.flipV ? el.h : 0} x2={el.w} y2={el.flipV ? 0 : el.h} stroke="transparent" stroke-width={Math.max(14, sw)} style="pointer-events:stroke" />
							<line
								x1="0" y1={el.flipV ? el.h : 0} x2={el.w} y2={el.flipV ? 0 : el.h}
								stroke={hex(el.stroke ?? el.fill)} stroke-width={sw} stroke-dasharray={el.dash ? `${sw * 3} ${sw * 2}` : undefined}
								marker-end={el.arrow === 'end' || el.arrow === 'both' ? `url(#ah-${el.id})` : undefined}
								marker-start={el.arrow === 'both' ? `url(#ah-${el.id})` : undefined}
							/>
						</svg>
					{:else}
						<svg width={el.w} height={el.h} style="overflow:visible;display:block">
							<path
								d={shapePath(el.geom ?? (el.ellipse ? 'ellipse' : el.radius ? 'roundRect' : 'rect'), el.w, el.h)}
								fill={hex(el.fill)} fill-opacity={el.opacity ?? 1}
								stroke={el.stroke ? hex(el.stroke) : 'none'} stroke-width={el.strokeW ?? 2} stroke-dasharray={el.dash ? '8 5' : undefined}
							/>
						</svg>
					{/if}
				{:else if el.type === 'chart'}
					<ChartSvg chart={el.chart} color={el.color} w={el.w} h={el.h} />
				{:else if el.type === 'img'}
					{@const id = `clip-${el.id}`}
					<svg width={el.w} height={el.h} style="display:block">
						<defs><clipPath {id}><path d={shapePath(el.geom ?? 'rect', el.w, el.h)} /></clipPath></defs>
						{#if el.src}
							<image href={el.src} width={el.w} height={el.h} preserveAspectRatio="xMidYMid slice" clip-path="url(#{id})" />
						{:else}
							<path d={shapePath(el.geom ?? 'rect', el.w, el.h)} fill="#d9dde3" />
							<text x={el.w / 2} y={el.h / 2} text-anchor="middle" dominant-baseline="central" font-size="18" fill="#7b8794">Duplo clique para carregar</text>
						{/if}
					</svg>
				{:else if el.type === 'table'}
					<table class="h-full w-full border-collapse" style="font-size:{(el.size ?? 16) * FS}px;table-layout:fixed">
						<tbody>
							{#each el.rows as row, r (r)}
								<tr style="height:{100 / el.rows.length}%">
									{#each row as v, c (c)}
										<td style="border:1px solid #D5DAE0;padding:0 8px;background:{r === 0 ? hex(el.color) : r % 2 ? '#F4F6F9' : '#FFFFFF'};color:{r === 0 ? '#fff' : '#1B2733'};font-weight:{r === 0 ? 700 : 400}">
											{#if editingId === el.id}
												<input class="w-full bg-transparent outline-none" value={v} oninput={(e) => oncell?.(el.id, r, c, e.currentTarget.value)} onpointerdown={(e) => e.stopPropagation()} />
											{:else}{v}{/if}
										</td>
									{/each}
								</tr>
							{/each}
						</tbody>
					</table>
				{/if}
			</div>
		{/each}
	</div>
</div>
