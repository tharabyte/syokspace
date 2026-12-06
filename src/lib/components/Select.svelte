<script lang="ts">
	// One choice from a list (sk-select), with its label: a button showing the
	// choice, opening a list with a search at its top. The search filters the
	// options here, or, given `onQuery`, is handed out so the screen can look
	// further (people by name) and give the options it found. In the search the
	// arrow keys move, Enter picks, Escape closes and gives focus back.
	import Avatar from '#lib/components/Avatar.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/components/types.ts';

	type Option = {
		id: string;
		title: string;
		sub?: string;
		/** A person: their letter in their colour. */
		person?: { name: string; hue: number };
		/** A thing: its mark. */
		icon?: IconName;
	};

	let {
		label,
		placeholder,
		searchLabel,
		empty,
		options,
		value,
		icon,
		hint,
		disabled = false,
		onQuery,
		onPick
	}: {
		/** The field's label, which names the button: "To". */
		label: string;
		/** Shown while nothing is chosen: "Name or @handle". */
		placeholder: string;
		/** Names the search field: "Search people". */
		searchLabel: string;
		/** Shown when the search finds nothing: "Nobody by that name." */
		empty: string;
		options: Option[];
		/** The chosen option's id, or null. */
		value: string | null;
		/** A mark at the start of the button when nothing is chosen (search). */
		icon?: IconName;
		/** A quiet line under the field. */
		hint?: string;
		disabled?: boolean;
		/** The search words as they change; given, the options are not filtered here. */
		onQuery?: (query: string) => void;
		onPick: (id: string) => void;
	} = $props();

	const uid = $props.id();
	const labelId = `${uid}-label`;
	const valueId = `${uid}-value`;
	const listId = `${uid}-list`;
	const hintId = `${uid}-hint`;

	let open = $state(false);
	let query = $state('');
	let active = $state(0);
	let button: HTMLButtonElement;
	let search: HTMLInputElement | undefined = $state();

	const chosen = $derived(options.find((o) => o.id === value) ?? null);
	const words = (text: string) => text.trim().replace(/^@+/, '').toLocaleLowerCase();
	const shown = $derived.by(() => {
		if (onQuery) return options;
		const q = words(query);
		if (!q) return options;
		return options.filter(
			(o) => o.title.toLocaleLowerCase().includes(q) || words(o.sub ?? '').includes(q)
		);
	});
	const activeId = $derived(shown[active] ? `${listId}-${shown[active].id}` : undefined);

	$effect(() => {
		if (open) search?.focus();
	});

	function show() {
		if (disabled) return;
		query = '';
		active = 0;
		onQuery?.('');
		open = true;
	}

	function close(focusButton: boolean) {
		open = false;
		if (focusButton) button.focus();
	}

	function pick(id: string) {
		onPick(id);
		close(true);
	}

	function typed(value: string) {
		query = value;
		active = 0;
		onQuery?.(value);
	}

	function keydown(e: KeyboardEvent) {
		if (e.key === 'ArrowDown') active = Math.min(active + 1, shown.length - 1);
		else if (e.key === 'ArrowUp') active = Math.max(active - 1, 0);
		else if (e.key === 'Home') active = 0;
		else if (e.key === 'End') active = shown.length - 1;
		else if (e.key === 'Enter') {
			const option = shown[active];
			if (option) pick(option.id);
		} else if (e.key === 'Escape') {
			e.stopPropagation();
			close(true);
		} else return;
		e.preventDefault();
	}

	// focus leaving the field and its list closes the list
	function focusout(e: FocusEvent) {
		const to = e.relatedTarget;
		if (open && !(to instanceof Node && (e.currentTarget as HTMLElement).contains(to)))
			open = false;
	}
</script>

<div class="sk-field">
	<span class="sk-field__label" id={labelId}>{label}</span>
	<div class="sk-select" onfocusout={focusout}>
		<button
			bind:this={button}
			type="button"
			class="sk-select__button"
			aria-haspopup="listbox"
			aria-expanded={open}
			aria-labelledby="{labelId} {valueId}"
			aria-describedby={hint ? hintId : undefined}
			{disabled}
			onclick={() => (open ? close(false) : show())}
			onkeydown={(e) => {
				if (e.key === 'ArrowDown' && !open) {
					e.preventDefault();
					show();
				}
			}}
		>
			{#if chosen?.person}
				<Avatar name={chosen.person.name} hue={chosen.person.hue} size="sm" />
			{:else if chosen?.icon}
				<span class="mark"><Icon name={chosen.icon} size={16} /></span>
			{:else if !chosen && icon}
				<Icon name={icon} size={16} />
			{/if}
			<span class={['sk-select__value', !chosen && 'sk-select__value--empty']} id={valueId}>
				{#if chosen}
					{chosen.title}
					{#if chosen.sub}<span class="sk-quiet">{chosen.sub}</span>{/if}
				{:else}
					{placeholder}
				{/if}
			</span>
			<Icon name="down" size={16} />
		</button>
		{#if open}
			<div class="sk-results sk-results--float">
				<label class="sk-select__search">
					<Icon name="search" size={16} />
					<input
						bind:this={search}
						value={query}
						role="combobox"
						aria-label={searchLabel}
						aria-expanded="true"
						aria-controls={listId}
						aria-autocomplete="list"
						aria-activedescendant={activeId}
						autocomplete="off"
						oninput={(e) => typed(e.currentTarget.value)}
						onkeydown={keydown}
					/>
				</label>
				<div id={listId} class="list" role="listbox" aria-label={label}>
					{#each shown as option, i (option.id)}
						<!-- focus stays in the search (aria-activedescendant); the arrow keys there move -->
						<!-- svelte-ignore a11y_click_events_have_key_events -->
						<div
							id="{listId}-{option.id}"
							class={['sk-row', i === active && 'sk-row--active']}
							role="option"
							tabindex="-1"
							aria-selected={option.id === value}
							onmousedown={(e) => e.preventDefault()}
							onclick={() => pick(option.id)}
						>
							{#if option.person}
								<Avatar name={option.person.name} hue={option.person.hue} />
							{:else if option.icon}
								<span class="sk-row__mark sk-row__mark--station">
									<Icon name={option.icon} size={16} />
								</span>
							{/if}
							<span class="sk-row__main">
								<span class="sk-row__title">{option.title}</span>
								{#if option.sub}<span class="sk-row__sub">{option.sub}</span>{/if}
							</span>
						</div>
					{/each}
				</div>
				{#if shown.length === 0 && query.trim()}
					<p class="sk-select__none" role="status">{empty}</p>
				{/if}
			</div>
		{/if}
	</div>
	{#if hint}<span class="sk-field__hint" id={hintId}>{hint}</span>{/if}
</div>

<style>
	.list {
		display: flex;
		flex-direction: column;
		gap: inherit;
	}
	/* a station chosen shows its mark in ice, as its row does */
	.mark {
		display: inline-flex;
		color: var(--ice);
	}
	p {
		margin: 0;
	}
</style>
