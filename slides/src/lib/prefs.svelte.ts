export type Tone = 'neutro' | 'formal' | 'descontraido' | 'conciso';

const KEY = 'Officify.prefs';
const defaults = {
	user: { name: 'devilwolfpt', color: '#c0845f', start: 'workspace' as 'workspace' | 'chat' },
	ai: { model: '', temperature: 0.7, tone: 'neutro' as Tone, instructions: '' }
};

function load() {
	try {
		const j = JSON.parse(localStorage.getItem(KEY) ?? '{}');
		return {
			user: { ...defaults.user, name: localStorage.getItem('Officify.user') ?? defaults.user.name, ...j.user },
			ai: { ...defaults.ai, model: localStorage.getItem('Officify.model') ?? '', ...j.ai }
		};
	} catch {
		return structuredClone(defaults);
	}
}

export const prefs = $state(load());

$effect.root(() => {
	$effect(() => {
		try {
			localStorage.setItem(KEY, JSON.stringify($state.snapshot(prefs)));
		} catch {
			/* storage unavailable */
		}
	});
});

export const TONES: Record<Tone, { label: string; text: string }> = {
	neutro: { label: 'Neutro', text: '' },
	formal: { label: 'Formal', text: 'Usa um tom formal e profissional.' },
	descontraido: { label: 'Descontraído', text: 'Usa um tom descontraído e próximo.' },
	conciso: { label: 'Conciso', text: 'Sê muito conciso e direto, sem rodeios.' }
};

export const systemExtras = () =>
	[TONES[prefs.ai.tone].text, prefs.ai.instructions.trim() && `Instruções do utilizador: ${prefs.ai.instructions.trim()}`]
		.filter(Boolean)
		.join('\n');
