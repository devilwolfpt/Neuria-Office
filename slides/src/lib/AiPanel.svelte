<script lang="ts">
	import { tick } from 'svelte';
	import { FolderOpen, Sparkles, X } from '@lucide/svelte';
	import { copilotChat, listModels, stripThinking, streamChat } from './ai';
	import { ggufAdd, ggufBrowse, ggufInstall, ggufStatus } from './gguf';
	import { prefs, systemExtras } from './prefs.svelte';

	interface Props {
		system: string;
		actions: { label: string; prompt: string }[];
		context: () => string;
		apply: (text: string) => void;
		applyLabel?: string;
		accent: string;
	}
	let { system, actions, context, apply, applyLabel = 'Inserir', accent }: Props = $props();

	let mode = $state<'copilot' | 'local'>('copilot');
	let models = $state<string[]>([]);
	let model = $state('');
	let prompt = $state('');
	let output = $state('');
	let busy = $state(false);
	let error = $state('');
	let ctrl: AbortController | undefined;
	let conversationId = $state<string | undefined>();
	let engineError = $state('');
	let askPath = $state(false);
	let manualPath = $state('');
	let installing = $state(false);
	let modelsOpen = $state(false);
	let localLoading = $state(false);
	let localError = $state('');
	let closeButton = $state<HTMLButtonElement>();
	let triggerButton = $state<HTMLButtonElement>();
	let modelDialog = $state<HTMLDivElement>();
	let mobilePanelOpen = $state(false);
	let mobileToggleButton = $state<HTMLButtonElement>();
	let mobilePanelCloseButton = $state<HTMLButtonElement>();
	let mobilePromptInput = $state<HTMLInputElement>();
	let aiPanelElement = $state<HTMLElement>();
	const COPILOT_MESSAGE_LIMIT = 4000;

	const stars = Array.from({ length: 24 }, (_, i) => ({
		x: (i * 37 + 11) % 100,
		y: (i * 53 + 7) % 100,
		delay: ((i * 0.19) % 3).toFixed(2),
		size: i % 5 === 0 ? 2 : 1
	}));

	async function install() {
		installing = true;
		error = '';
		try {
			await ggufInstall();
			await checkEngine();
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		} finally {
			installing = false;
		}
	}

	async function checkEngine() {
		try {
			const st = await ggufStatus();
			engineError = st.engine ? '' : st.error;
		} catch {
			engineError = '';
		}
	}

	async function loadLocalOptions() {
		localLoading = true;
		localError = '';
		try {
			models = await listModels();
			const saved = prefs.ai.model;
			model = models.includes(saved) ? saved : (models[0] ?? '');
		} catch (e) {
			localError = e instanceof Error ? e.message : String(e);
		} finally {
			localLoading = false;
		}
		await checkEngine();
	}

	async function pick(action: () => Promise<{ id: string }>) {
		error = '';
		try {
			const { id } = await action();
			if (!id) return;
			askPath = false;
			manualPath = '';
			models = await listModels();
			model = id;
			prefs.ai.model = id;
			mode = 'local';
			checkEngine();
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
			askPath = true;
		}
	}
	const addGguf = () => pick(ggufBrowse);

	function openModels() {
		modelsOpen = true;
		setTimeout(() => closeButton?.focus(), 0);
		void loadLocalOptions();
	}

	function closeModels() {
		modelsOpen = false;
		setTimeout(() => triggerButton?.focus(), 0);
	}

	function isVisibleFocusTarget(element: HTMLElement | undefined): element is HTMLElement {
		if (!element?.isConnected || element.matches(':disabled')) return false;
		const style = getComputedStyle(element);
		return style.display !== 'none' && style.visibility === 'visible' && element.getClientRects().length > 0;
	}

	async function openMobilePanel() {
		mobilePanelOpen = true;
		await tick();
		await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
		const focusInsidePanel = () => {
			for (const target of [mobilePanelCloseButton, mobilePromptInput, aiPanelElement]) {
				if (!isVisibleFocusTarget(target)) continue;
				target.focus({ preventScroll: true });
				if (document.activeElement === target) return true;
			}
			return false;
		};
		if (!focusInsidePanel()) {
			await new Promise<void>((resolve) => setTimeout(resolve, 220));
			await tick();
			focusInsidePanel();
		}
	}

	function closeMobilePanel() {
		mobilePanelOpen = false;
		setTimeout(() => mobileToggleButton?.focus(), 0);
	}

	function handleDialogKeydown(event: KeyboardEvent) {
		if (!modelsOpen) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			closeModels();
			return;
		}
		if (event.key !== 'Tab') return;

		const focusable = modelDialog?.querySelectorAll<HTMLElement>(
			'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
		);
		if (!focusable?.length) {
			event.preventDefault();
			return;
		}
		const first = focusable[0];
		const last = focusable[focusable.length - 1];
		if (event.shiftKey && (document.activeElement === first || !modelDialog?.contains(document.activeElement))) {
			event.preventDefault();
			last.focus();
		} else if (!event.shiftKey && (document.activeElement === last || !modelDialog?.contains(document.activeElement))) {
			event.preventDefault();
			first.focus();
		}
	}

	async function run(p: string) {
		if (!p.trim() || busy || (mode === 'local' && !model)) return;
		error = '';
		output = '';
		const ctx = context();
		const extra = [system, systemExtras()].filter(Boolean).join('\n');
		const user = (ctx ? `Conteúdo atual:\n""\"\n${ctx.slice(0, 12000)}\n""\"\n\n` : '') + p;
		let copilotMessage = '';
		if (mode === 'copilot') {
			const systemPrefix = extra ? `${extra}\n\n` : '';
			const fixedMessage = systemPrefix + p;
			if (fixedMessage.length > COPILOT_MESSAGE_LIMIT) {
				error = 'As instruções e o pedido excedem o limite de 4000 caracteres do Copilot. Encurta o pedido ou as instruções e tenta novamente.';
				return;
			}
			const contextStart = 'Conteúdo atual:\n"""\n';
			const contextEnd = '\n"""\n\n';
			const contextBudget =
				COPILOT_MESSAGE_LIMIT - fixedMessage.length - contextStart.length - contextEnd.length;
			let limitedContext = '';
			if (ctx && contextBudget > 0) {
				for (const character of ctx) {
					if (limitedContext.length + character.length > contextBudget) break;
					limitedContext += character;
				}
			}
			copilotMessage =
				systemPrefix + (limitedContext ? contextStart + limitedContext + contextEnd : '') + p;
		}
		busy = true;
		ctrl = new AbortController();

		try {
			if (mode === 'copilot') {
				const result = await copilotChat(
					copilotMessage,
					conversationId,
					ctrl.signal
				);
				output = result.text ?? '';
				conversationId = result.conversationId ?? conversationId;
			} else {
				for await (const piece of streamChat(
					model,
					[
						{ role: 'system', content: extra },
						{ role: 'user', content: user }
					],
					ctrl.signal,
					prefs.ai.temperature
				)) {
					output += piece;
				}
			}
		} catch (e) {
			if ((e as Error).name !== 'AbortError') {
				error = e instanceof Error ? e.message : String(e);
			}
		} finally {
			busy = false;
		}
	}

	const clean = $derived(stripThinking(output));
</script>

<svelte:window onkeydown={handleDialogKeydown} />

<button
	bind:this={mobileToggleButton}
	class="mobile-copilot-toggle"
	class:mobile-open={mobilePanelOpen}
	type="button"
	aria-controls="ai-panel"
	aria-expanded={mobilePanelOpen}
	onclick={openMobilePanel}
>
	<Sparkles size={16} strokeWidth={1.8} />
	<span>Copilot</span>
	<span class={`mode-dot ${mode}`}></span>
</button>

<aside
	bind:this={aiPanelElement}
	id="ai-panel"
	class="ai-panel"
	class:mobile-open={mobilePanelOpen}
	tabindex="-1"
>
	<header class="panel-header">
		<div>
			<p class="eyebrow">Neuria Office</p>
			<h2>Copilot</h2>
		</div>
		<div class="header-actions">
			<button
				bind:this={triggerButton}
				class="model-button"
				type="button"
				onclick={openModels}
				aria-haspopup="dialog"
				aria-expanded={modelsOpen}
				aria-controls="model-picker-dialog"
			>
				<span class={`mode-dot ${mode}`}></span>
				<span>{mode === 'copilot' ? 'Copilot online' : 'Modelo local'}</span>
			</button>
			<button
				bind:this={mobilePanelCloseButton}
				class="mobile-panel-close"
				type="button"
				aria-label="Fechar Copilot"
				onclick={closeMobilePanel}
			><X size={17} strokeWidth={1.8} /></button>
		</div>
	</header>

	{#if mode === 'copilot'}
		<p class="online-note"><span></span> Copilot online · sem download local</p>
	{:else}
		<p class="online-note local"><span></span> Modelo local opcional</p>
	{/if}

	<div class="quick-actions" aria-label="Ações rápidas">
		{#each actions as action (action.label)}
			<button
				type="button"
				disabled={busy || (mode === 'local' && !model)}
				onclick={() => run(action.prompt)}
			>{action.label}</button>
		{/each}
	</div>

	<form
		class="prompt-form"
		onsubmit={(e) => {
			e.preventDefault();
			run(prompt);
		}}
	>
		<label for="ai-prompt" class="sr-only">Mensagem para o assistente</label>
		<input
			bind:this={mobilePromptInput}
			id="ai-prompt"
			placeholder="Pede algo ao Copilot…"
			bind:value={prompt}
		/>
		{#if busy}
			<button type="button" class="send-button stop" onclick={() => ctrl?.abort()}>Parar</button>
		{:else}
			<button
				type="submit"
				class="send-button"
				style={`--accent:${accent}`}
				disabled={!prompt.trim() || (mode === 'local' && !model)}
			>Enviar</button>
		{/if}
	</form>

	{#if error}<p class="error-message" role="alert">{error}</p>{/if}

	<div class="response-area" aria-live="polite">
		{#if clean}
			{clean}
		{:else if busy}
			<span class="thinking">{mode === 'copilot' ? 'A contactar o Copilot…' : 'A processar no modelo local…'}</span>
		{:else}
			<span class="empty-response">A resposta aparecerá aqui.</span>
		{/if}
	</div>

	<button
		type="button"
		class="insert-button"
		disabled={!clean || busy}
		onclick={() => apply(clean)}
	>{applyLabel}</button>
</aside>

{#if modelsOpen}
	<div class="modal-layer" role="presentation">
		<button class="modal-backdrop" type="button" aria-label="Fechar seletor de modelos" onclick={closeModels}></button>
		<div
			bind:this={modelDialog}
			id="model-picker-dialog"
			class="models-modal"
			role="dialog"
			aria-modal="true"
			aria-labelledby="models-title"
		>
			<div class="aurora" aria-hidden="true"></div>
			<div class="starfield" aria-hidden="true">
				{#each stars as star}
					<i
						style={`left:${star.x}%;top:${star.y}%;width:${star.size}px;height:${star.size}px;animation-delay:${star.delay}s`}
					></i>
				{/each}
			</div>

			<header class="modal-header">
				<div>
					<p class="eyebrow">Assistente</p>
					<h3 id="models-title">Escolher modelo</h3>
				</div>
				<button bind:this={closeButton} class="close-button" type="button" aria-label="Fechar" onclick={closeModels}>
					<X size={18} strokeWidth={1.8} />
				</button>
			</header>

			<div class="modal-content">
				<button
					type="button"
					class={`provider-card ${mode === 'copilot' ? 'selected' : ''}`}
					onclick={() => {
						mode = 'copilot';
						error = '';
						closeModels();
					}}
				>
					<span class="provider-mark">
						<span></span>
					</span>
					<span class="provider-copy">
						<strong>Copilot online</strong>
						<small>Pronto a usar · não precisa de modelo local</small>
					</span>
					<span class="check">{mode === 'copilot' ? 'Selecionado' : 'Usar'}</span>
				</button>

				<div class="local-section">
					<div class="section-heading">
						<div>
							<p>Opções locais</p>
							<small>Usa os modelos existentes e as definições locais da aplicação.</small>
						</div>
					</div>

					{#if localLoading}<p class="local-status" role="status">A carregar opções locais…</p>{/if}
					{#if localError}<p class="local-error" role="alert">{localError}</p>{/if}
					<label for="local-model">Modelo disponível</label>
					<select
						id="local-model"
						bind:value={model}
						disabled={localLoading}
						onchange={() => {
							prefs.ai.model = model;
							mode = 'local';
						}}
						aria-label="Modelo local"
					>
						{#if !models.length}<option value="">Nenhum modelo carregado</option>{/if}
						{#each models as m (m)}<option value={m}>{m}</option>{/each}
					</select>

					<div class="local-actions">
						<button type="button" onclick={addGguf}>
							<FolderOpen size={15} strokeWidth={1.8} />
							Escolher ficheiro .gguf
						</button>
						<a href="#/">Preferências</a>
					</div>

					{#if askPath}
						<form
							class="manual-path"
							onsubmit={(e) => (e.preventDefault(), manualPath.trim() && pick(() => ggufAdd(manualPath.trim())))}
						>
							<label for="manual-path">Caminho manual</label>
							<div>
								<input id="manual-path" placeholder="C:\Modelos\modelo.gguf" bind:value={manualPath} />
								<button type="submit">Adicionar</button>
							</div>
						</form>
					{/if}

					{#if engineError}
						<div class="engine-error" role="status">
							<span>{engineError}</span>
							<button type="button" disabled={installing} onclick={install}>
								{installing ? 'A instalar…' : 'Instalar motor'}
							</button>
						</div>
					{/if}
				</div>
			</div>
		</div>
	</div>
{/if}

<style>
	.ai-panel {
		position: relative;
		display: flex;
		height: 100%;
		width: 20rem;
		min-width: 20rem;
		flex-direction: column;
		gap: 0.75rem;
		padding: 1rem;
		border-left: 1px solid rgba(255,255,255,0.08);
		background: #05060a;
		color: #f4f6fb;
	}
	.panel-header, .modal-header { display:flex; align-items:flex-start; justify-content:space-between; gap:1rem; }
	.eyebrow { margin:0 0 .15rem; color:#7f8798; font-size:.64rem; font-weight:700; letter-spacing:.16em; text-transform:uppercase; }
	h2, h3 { margin:0; }
	h2 { font-size:1.05rem; letter-spacing:-.02em; }
	h3 { font-size:1.15rem; letter-spacing:-.025em; }
	.model-button {
		display:flex; align-items:center; gap:.45rem; height:2rem; border:1px solid rgba(255,255,255,.09);
		border-radius:.55rem; background:rgba(255,255,255,.025); color:#d8dce6; padding:.25rem .55rem; font-size:.68rem;
	}
	.header-actions { display:flex; align-items:center; gap:.4rem; }
	.mobile-copilot-toggle, .mobile-panel-close { display:none; }
	.mode-dot { width:.42rem; height:.42rem; border-radius:50%; background:#65e6d1; box-shadow:0 0 10px rgba(101,230,209,.55); }
	.mode-dot.local { background:#9a90ff; box-shadow:0 0 10px rgba(154,144,255,.45); }
	.online-note { display:flex; align-items:center; gap:.45rem; margin:-.25rem 0 0; color:#929aaa; font-size:.72rem; }
	.online-note span { width:.35rem; height:.35rem; border-radius:50%; background:#65e6d1; }
	.online-note.local span { background:#9a90ff; }
	.quick-actions { display:flex; flex-wrap:wrap; gap:.4rem; }
	.quick-actions button {
		border:1px solid rgba(255,255,255,.08); border-radius:.55rem; background:#0b0d13; color:#cdd2de;
		padding:.38rem .55rem; font-size:.68rem; transition:.16s ease;
	}
	.quick-actions button:hover:not(:disabled), .model-button:hover { border-color:rgba(132,193,255,.35); background:#10131c; }
	button:focus-visible, input:focus-visible, select:focus-visible, a:focus-visible {
		outline:2px solid #79baff; outline-offset:2px;
	}
	button:disabled { opacity:.42; cursor:not-allowed; }
	.prompt-form { display:flex; gap:.45rem; }
	.prompt-form input {
		min-width:0; flex:1; height:2.45rem; border:1px solid rgba(255,255,255,.09); border-radius:.65rem;
		background:#0a0c12; color:#f5f7fb; padding:0 .7rem; font-size:.78rem;
	}
	.prompt-form input::placeholder { color:#737a89; }
	.send-button {
		height:2.45rem; border:0; border-radius:.65rem; background:var(--accent,#79baff); color:#071018;
		padding:0 .75rem; font-size:.72rem; font-weight:750;
	}
	.send-button.stop { border:1px solid rgba(255,255,255,.12); background:#171a22; color:#eceff6; }
	.error-message { margin:-.2rem 0 0; color:#f2a5a5; font-size:.72rem; line-height:1.35; }
	.response-area {
		min-height:0; flex:1; overflow:auto; border:1px solid rgba(255,255,255,.075); border-radius:.72rem;
		background:#080a0f; padding:.8rem; color:#dde1ea; font-size:.78rem; line-height:1.55; white-space:pre-wrap;
	}
	.empty-response { color:#777f90; }
	.thinking { color:#aeb8cb; animation:shimmer 1.8s ease-in-out infinite; }
	.insert-button {
		height:2.45rem; border:1px solid rgba(255,255,255,.09); border-radius:.65rem; background:#10131a; color:#e7eaf1; font-size:.75rem;
	}
	.insert-button:hover:not(:disabled) { background:#151925; border-color:rgba(121,186,255,.28); }
	.modal-layer { position:fixed; inset:0; z-index:1000000; display:grid; place-items:center; padding:1rem; }
	.modal-backdrop { position:absolute; inset:0; border:0; background:rgba(1,3,8,.78); backdrop-filter:blur(10px); }
	.models-modal {
		position:relative; width:min(31rem, calc(100vw - 2rem)); max-height:calc(100dvh - 2rem); overflow:hidden;
		border:1px solid rgba(174,201,255,.16); border-radius:1rem; background:#080a10;
		box-shadow:0 28px 90px rgba(0,0,0,.62), inset 0 1px rgba(255,255,255,.04); color:#f6f8fc;
	}
	.aurora {
		position:absolute; inset:-35% -20% auto -20%; height:70%; pointer-events:none;
		background:
			radial-gradient(ellipse at 18% 55%, rgba(91,196,255,.32), transparent 32%),
			radial-gradient(ellipse at 48% 20%, rgba(129,119,255,.26), transparent 34%),
			radial-gradient(ellipse at 78% 52%, rgba(255,125,202,.22), transparent 30%);
		filter:blur(18px); animation:aurora 12s ease-in-out infinite alternate;
	}
	.starfield { position:absolute; inset:0; pointer-events:none; opacity:.72; }
	.starfield i {
		position:absolute; display:block; border-radius:50%; background:#dfeeff;
		box-shadow:0 0 7px rgba(160,210,255,.9); opacity:.15; animation:twinkle 3.6s ease-in-out infinite;
	}
	.modal-header { position:relative; z-index:2; padding:1.1rem 1.1rem .8rem; }
	.close-button {
		display:grid; width:2rem; height:2rem; place-items:center; border:1px solid rgba(255,255,255,.09);
		border-radius:.55rem; background:rgba(7,9,15,.72); color:#cfd5e3;
	}
	.modal-content { position:relative; z-index:2; max-height:calc(100dvh - 7.5rem); overflow:auto; padding:.35rem 1.1rem 1.1rem; }
	.provider-card {
		display:grid; width:100%; grid-template-columns:auto 1fr auto; align-items:center; gap:.75rem;
		border:1px solid rgba(255,255,255,.09); border-radius:.75rem; background:rgba(10,12,18,.88);
		padding:.72rem; color:#eef1f7; text-align:left;
	}
	.provider-card.selected { border-color:rgba(126,202,255,.42); background:rgba(14,18,28,.92); box-shadow:0 0 28px rgba(90,154,255,.08); }
	.provider-mark { display:grid; width:2.25rem; height:2.25rem; place-items:center; border-radius:.65rem; background:linear-gradient(145deg,#83caff,#7774ff 58%,#ee83c4); }
	.provider-mark span { width:.62rem; height:.62rem; border-radius:50%; background:white; box-shadow:0 0 12px white; }
	.provider-copy { display:flex; min-width:0; flex-direction:column; gap:.15rem; }
	.provider-copy strong { font-size:.82rem; }
	.provider-copy small { color:#929aaa; font-size:.68rem; }
	.check { color:#9fd6ff; font-size:.66rem; }
	.local-section { margin-top:.85rem; border-top:1px solid rgba(255,255,255,.075); padding-top:.85rem; }
	.section-heading { display:flex; justify-content:space-between; margin-bottom:.65rem; }
	.section-heading p { margin:0 0 .12rem; font-size:.78rem; font-weight:700; }
	.section-heading small { color:#858d9d; font-size:.67rem; }
	.local-section > label, .manual-path label { display:block; margin-bottom:.35rem; color:#9aa1af; font-size:.66rem; }
	.local-section select, .manual-path input {
		width:100%; height:2.35rem; border:1px solid rgba(255,255,255,.09); border-radius:.58rem;
		background:#0d1017; color:#edf0f6; padding:0 .65rem; font-size:.72rem;
	}
	.local-actions { display:flex; align-items:center; justify-content:space-between; margin-top:.55rem; }
	.local-actions button {
		display:flex; align-items:center; gap:.42rem; border:1px solid rgba(255,255,255,.09); border-radius:.55rem;
		background:#0d1017; color:#d9deea; padding:.48rem .58rem; font-size:.68rem;
	}
	.local-actions a { color:#9fb2d1; font-size:.68rem; text-decoration:none; }
	.manual-path { margin-top:.7rem; }
	.manual-path div { display:flex; gap:.4rem; }
	.manual-path button { border:1px solid rgba(255,255,255,.09); border-radius:.55rem; background:#151925; color:#edf0f6; padding:0 .65rem; font-size:.68rem; }
	.engine-error { display:flex; align-items:center; justify-content:space-between; gap:.6rem; margin-top:.65rem; border:1px solid rgba(255,160,160,.12); border-radius:.55rem; background:rgba(80,28,28,.18); padding:.55rem; color:#cdaaaa; font-size:.66rem; }
	.engine-error button { flex:none; border:1px solid rgba(255,255,255,.1); border-radius:.45rem; background:#20151b; color:#eee; padding:.38rem .48rem; font-size:.66rem; }
	.local-status, .local-error { margin:.4rem 0; font-size:.68rem; }
	.local-status { color:#9aa8be; }
	.local-error { color:#f2a5a5; }
	@keyframes twinkle { 0%,100% { opacity:.12; transform:scale(.7); } 50% { opacity:.85; transform:scale(1.25); } }
	@keyframes aurora { 0% { transform:translate3d(-2%,0,0) scale(1); } 100% { transform:translate3d(3%,4%,0) scale(1.08); } }
	@keyframes shimmer { 50% { opacity:.55; } }
	@media (max-width:640px) {
		.ai-panel {
			position:fixed;
			inset:auto 0 0;
			z-index:900;
			width:auto;
			min-width:0;
			max-width:100vw;
			height:min(44dvh, 28rem);
			border-top:1px solid rgba(174,201,255,.16);
			border-left:0;
			padding:.75rem;
			box-shadow:0 -18px 48px rgba(0,0,0,.42);
			visibility:hidden;
			pointer-events:none;
			transform:translateY(calc(100% + 1rem));
			opacity:0;
			transition:transform .18s ease, opacity .18s ease;
		}
		.ai-panel.mobile-open {
			visibility:visible;
			pointer-events:auto;
			transform:translateY(0);
			opacity:1;
		}
		.mobile-copilot-toggle {
			position:fixed;
			right:.9rem;
			bottom:.9rem;
			z-index:901;
			display:flex;
			align-items:center;
			gap:.5rem;
			min-height:2.8rem;
			border:1px solid rgba(174,201,255,.2);
			border-radius:999px;
			background:#10131c;
			color:#f4f6fb;
			padding:0 .9rem;
			box-shadow:0 10px 32px rgba(0,0,0,.4);
			font-size:.78rem;
			font-weight:650;
		}
		.mobile-copilot-toggle.mobile-open { display:none; }
		.mobile-panel-close {
			display:grid;
			width:2rem;
			height:2rem;
			place-items:center;
			border:1px solid rgba(255,255,255,.09);
			border-radius:.55rem;
			background:rgba(255,255,255,.025);
			color:#d8dce6;
		}
		.modal-layer { align-items:end; padding:.5rem; }
		.models-modal { width:100%; max-height:85dvh; border-radius:.9rem; }
	}
	@media (prefers-reduced-motion: reduce) {
		.ai-panel *, .models-modal *, .mobile-copilot-toggle { animation:none !important; transition:none !important; }
	}
</style>
