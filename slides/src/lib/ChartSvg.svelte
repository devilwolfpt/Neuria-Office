<script lang="ts">
	import { chartPrims } from './formats/chart';
	import { piePath } from './formats/shapes';
	import type { ChartData } from './formats/model';

	let { chart, color, w, h }: { chart: ChartData; color: string; w: number; h: number } = $props();
	const prims = $derived(chartPrims(chart, color, w, h));
	const c = (v: string) => '#' + v;
</script>

<svg width={w} height={h} viewBox="0 0 {w} {h}" style="overflow:visible;display:block" font-family="Calibri, Arial, sans-serif">
	{#each prims as p, i (i)}
		{#if p.k === 'rect'}
			<rect x={p.x} y={p.y} width={p.w} height={p.h} fill={c(p.fill)} rx={p.radius ? Math.min(6, p.w / 2, p.h / 2) : 0} />
		{:else if p.k === 'ellipse'}
			<ellipse cx={p.x + p.w / 2} cy={p.y + p.h / 2} rx={p.w / 2} ry={p.h / 2} fill={c(p.fill)} />
		{:else if p.k === 'pie'}
			<path d={piePath(p.cx, p.cy, p.r, p.a0, p.a1)} fill={c(p.fill)} />
		{:else if p.k === 'seg'}
			<line x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke={c(p.color)} stroke-width={p.width} stroke-linecap="round" />
		{:else}
			<text
				x={p.align === 'c' ? p.x + p.w / 2 : p.align === 'r' ? p.x + p.w : p.x}
				y={p.y + p.h / 2}
				text-anchor={p.align === 'c' ? 'middle' : p.align === 'r' ? 'end' : 'start'}
				dominant-baseline="central"
				font-size={p.size * 0.78125}
				font-weight={p.bold ? 700 : 400}
				fill={c(p.color)}>{p.text}</text
			>
		{/if}
	{/each}
</svg>
