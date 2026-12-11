/* Zwifit web UI. Plain JavaScript, no build step. */
(() => {
	'use strict';

	/*
	 State, kept in sync with the server over socket.io.
	 */
	const state = {
		connected: false,
		settings: null,
		current: null,
		routes: [],
		recording: null, // { index, lastIncline, lastResistance } while recording a route
		debugLog: [],
		debugPanelOpen: localStorage.getItem('zwifit.debugPanel') !== 'closed'
	};
	const DEBUG_LOG_MAX = 500;

	const socket = io();
	const send = (event, data) => socket.emit('message', JSON.stringify({ event, data }));

	socket.on('connect', () => { state.connected = true; refresh(); });
	socket.on('disconnect', () => { state.connected = false; refresh(); });
	socket.on('message', ({ event, data }) => {
		switch (event) {
			case 'current':
				state.current = data;
				update();
				break;
			case 'readSettings': {
				const first = !state.settings;
				state.settings = data;
				// Don't redraw a form under the user's fingers.
				if (first || !isEditing()) {
					render();
				}
				break;
			}
			case 'readRoutes':
				state.routes = data || [];
				if (route().name.startsWith('route') && !isEditing()) {
					render();
				}
				break;
			case 'change':
				recordStep(data);
				break;
			case 'readDebugLog':
				state.debugLog = data || [];
				renderDebug();
				break;
			case 'debugLog':
				state.debugLog.push(data);
				if (state.debugLog.length > DEBUG_LOG_MAX) state.debugLog.shift();
				renderDebug();
				break;
		}
	});

	/*
	 Routing: #/, #/control/speed, #/routes, #/routes/new, #/routes/2, #/settings
	 */
	function route() {
		const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
		if (parts[0] === 'control') return { name: 'control', metric: parts[1] || 'speed' };
		if (parts[0] === 'routes' && parts[1]) return { name: 'routeForm', id: parts[1] };
		if (parts[0] === 'routes') return { name: 'routes' };
		if (parts[0] === 'settings') return { name: 'settings' };
		if (parts[0] === 'debug') return { name: 'debug' };
		return { name: 'dashboard' };
	}

	const views = {};
	let activeView = null;
	const $view = document.getElementById('view');

	window.addEventListener('hashchange', render);

	function render() {
		if (!state.settings || !state.current) {
			$view.innerHTML = '<div class="connecting">Connecting to Zwifit…</div>';
			return;
		}
		const r = route();
		activeView = views[r.name];
		$view.innerHTML = activeView.render(r);
		activeView.mount?.($view, r);
		update();
		refresh();
		renderDebug();
	}

	function update() {
		if (!activeView) {
			render();
			return;
		}
		updateTopbar($view);
		activeView.update?.($view, route());
		// The live debug panel follows the debug setting.
		if (!!document.querySelector('.debug-panel') !== showDebugPanel()) renderDebug();
	}

	function refresh() {
		let banner = document.querySelector('.offline');
		if (!state.connected && !banner) {
			banner = document.createElement('div');
			banner.className = 'offline';
			banner.textContent = 'Lost connection to Zwifit. Reconnecting…';
			document.body.append(banner);
		}
		else if (state.connected && banner) {
			banner.remove();
		}
	}

	/*
	 Helpers.
	 */
	const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
	const fixed = (n, digits) => (Number.isFinite(n) ? n : 0).toFixed(digits);
	const metric = () => state.settings.metric;
	const crossTrainer = () => state.settings.machineType === 'crossTrainer';
	const machine = () => (state.current && state.current.machine) || {};
	const isEditing = () => {
		const el = document.activeElement;
		return el && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) && el.type !== 'radio' && el.type !== 'checkbox';
	};
	const setText = (root, selector, text) => {
		const el = root.querySelector(selector);
		if (el && el.textContent !== text) el.textContent = text;
	};

	function toast(message) {
		const el = document.getElementById('toast');
		el.textContent = message;
		el.hidden = false;
		clearTimeout(toast.timer);
		toast.timer = setTimeout(() => { el.hidden = true; }, 1800);
	}

	const speed = () => (metric() ? machine().kph : machine().mph);

	function duration(seconds) {
		seconds = Math.floor(seconds || 0);
		const h = Math.floor(seconds / 3600);
		const m = Math.floor(seconds / 60) % 60;
		const s = seconds % 60;
		const pad = n => String(n).padStart(2, '0');
		return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
	}

	function pace() {
		const perHour = speed();
		if (!(perHour > 0.5)) return '-:--';
		const minutes = 60 / perHour;
		const whole = Math.floor(minutes);
		return `${whole}:${String(Math.floor((minutes - whole) * 60)).padStart(2, '0')}`;
	}

	const ICON = {
		logo: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18 9.5 8l3.5 5 2.5-3.5L21 18z" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/></svg>',
		cog: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.6 7.6 0 0 0-1.7-1L15 3h-4l-.4 2.9a7.6 7.6 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.6 7.6 0 0 0 1.7 1L11 21h4l.4-2.9a7.6 7.6 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"/></svg>',
		route: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2a3 3 0 0 0-1 5.83V15a5 5 0 0 0 5 5h5.17A3 3 0 1 0 18 16a3 3 0 0 0-2.83 2H10a3 3 0 0 1-3-3V7.83A3 3 0 0 0 6 2zm0 2a1 1 0 1 1 0 2 1 1 0 0 1 0-2zm12 14a1 1 0 1 1 0 2 1 1 0 0 1 0-2zM14 4h3a3 3 0 0 1 0 6h-4a1 1 0 0 0 0 2h1v2h-1a3 3 0 0 1 0-6h4a1 1 0 0 0 0-2h-3z"/></svg>',
		home: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 11h3v9h6v-6h2v6h6v-9h3z"/></svg>',
		back: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 4 7.5 12l8 8 1.5-1.5L10.5 12 17 5.5z"/></svg>'
	};

	/*
	 Top bar, shared by every view: brand, status chips and navigation.
	 */
	function topbar(nav) {
		return `
			<header class="topbar">
				<a class="brand" href="#/" aria-label="Zwifit dashboard">
					<span class="logo">${ICON.logo}</span>
					<span>Zwifit <span class="machine" data-bind="machineName"></span></span>
				</a>
				<span class="chip" data-chip="ifit"><span class="dot"></span>iFit <span class="sub"></span></span>
				<span class="chip" data-chip="bluetooth"><span class="dot"></span>Apps <span class="sub"></span></span>
				<span class="chip" data-chip="ant"><span class="dot"></span>ANT+ <span class="sub"></span></span>
				${nav}
			</header>`;
	}

	const homeNav = `
		<a class="iconbtn" href="#/routes" data-nav="routes" aria-label="Routes" title="Routes">${ICON.route}</a>
		<a class="iconbtn" href="#/settings" aria-label="Settings" title="Settings">${ICON.cog}</a>`;
	const backNav = (href = '#/', label = 'Dashboard') =>
		`<a class="iconbtn" href="${href}" aria-label="${label}" title="${label}">${href === '#/' ? ICON.home : ICON.back}</a>`;

	function updateTopbar(root) {
		const c = state.current;
		if (!c) return;
		setText(root, '[data-bind="machineName"]', crossTrainer() ? 'Cross trainer' : 'Treadmill');
		const chip = (key, dot, sub) => {
			const el = root.querySelector(`[data-chip="${key}"]`);
			if (!el) return;
			el.querySelector('.dot').className = `dot ${dot}`;
			setText(el, '.sub', sub);
		};
		chip('ifit', c.ifit.connected ? 'on' : '',
			c.ifit.simulated ? 'simulator' : c.ifit.connected ? (c.ifit.ip || 'connected') : c.ifit.scanning ? 'searching…' : 'offline');
		const apps = c.bluetooth.clients.length;
		chip('bluetooth', apps ? 'on' : c.bluetooth.available ? '' : 'idle',
			!c.bluetooth.available ? 'unavailable' : apps ? `${apps} connected` : c.bluetooth.advertising ? 'waiting' : 'off');
		const antOff = c.ant.profile === 'off';
		chip('ant', c.ant.broadcasting ? 'on' : antOff ? 'idle' : '',
			antOff ? 'off' : !c.ant.available ? 'unavailable' : !c.ant.stickConnected ? 'no stick' : (c.antProfiles[c.ant.profile] || '').replace(/ \(.*\)/, '').toLowerCase());
		root.querySelector('[data-nav="routes"]')?.classList.toggle('recording', !!state.recording);
	}

	/*
	 Dashboard.
	 */
	views.dashboard = {
		render() {
			const card = ({ key, label, color = '', link = '', big = false }) => {
				const tag = link ? 'a' : 'div';
				const href = link ? ` href="#/control/${link}"` : '';
				return `
					<${tag} class="stat ${color}${big ? ' big' : ''}"${href} data-stat="${key}">
						<span class="label">${label}<span class="hint"></span></span>
						<span class="value"><span class="amount">0</span><span class="unit"></span></span>
					</${tag}>`;
			};
			const cards = crossTrainer()
				? [
					{ key: 'speed', label: 'Speed', big: true },
					{ key: 'resistance', label: 'Resistance', color: 'red', link: 'resistance' },
					{ key: 'cadence', label: 'Cadence' },
					{ key: 'incline', label: 'Incline', color: 'yellow', link: 'incline' },
					{ key: 'hr', label: 'Heart rate', color: 'red' },
					{ key: 'distance', label: 'Distance', color: 'neutral' },
					{ key: 'time', label: 'Time', color: 'neutral' }
				]
				: [
					{ key: 'speed', label: 'Speed', link: 'speed', big: true },
					{ key: 'incline', label: 'Incline', color: 'yellow', link: 'incline' },
					{ key: 'cadence', label: 'Cadence' },
					{ key: 'pace', label: 'Pace', color: 'cyan' },
					{ key: 'hr', label: 'Heart rate', color: 'red' },
					{ key: 'distance', label: 'Distance', color: 'neutral' },
					{ key: 'time', label: 'Time', color: 'neutral' }
				];
			return `
				<div class="dashboard">
					${topbar(homeNav)}
					<section class="stats">${cards.map(card).join('')}</section>
				</div>`;
		},
		update(root) {
			const m = machine();
			const values = {
				speed: [fixed(speed(), 1), metric() ? 'km/h' : 'mph', `${fixed(metric() ? m.mph : m.kph, 1)} ${metric() ? 'mph' : 'km/h'}`],
				incline: [fixed(m.incline, 1), '%'],
				cadence: [fixed(m.cadence, 0), crossTrainer() ? 'rpm' : 'spm'],
				resistance: [fixed(m.resistance, 0), 'level'],
				pace: [pace(), metric() ? '/km' : '/mi'],
				hr: [m.hr > 0 ? fixed(m.hr, 0) : '--', 'bpm'],
				distance: [fixed(metric() ? m.kilometers : m.miles, 2), metric() ? 'km' : 'mi'],
				time: [duration(m.time), '']
			};
			for (const [key, [amount, unit, hint = '']] of Object.entries(values)) {
				setText(root, `[data-stat="${key}"] .amount`, amount);
				setText(root, `[data-stat="${key}"] .unit`, unit);
				setText(root, `[data-stat="${key}"] .hint`, hint);
			}
		}
	};

	/*
	 Control keypad: #/control/speed | incline | resistance
	 */
	views.control = {
		entry: '',
		// The last value we asked for, so quick taps build on it rather than
		// on the machine's (slightly behind) reported value.
		pending: null,
		config(metricName) {
			const s = state.settings;
			switch (metricName) {
				case 'incline':
					return { key: 'incline', label: 'Incline', unit: '%', step: s.inclineStep || 0.5, min: s.inclineMin, max: s.inclineMax, digits: 1, value: () => machine().incline, data: v => ({ incline: v }) };
				case 'resistance':
					return { key: 'resistance', label: 'Resistance', unit: '', step: s.resistanceStep || 1, min: s.resistanceMin, max: s.resistanceMax, digits: 0, value: () => machine().resistance, data: v => ({ resistance: v }) };
				default:
					return { key: 'speed', label: 'Speed', unit: metric() ? ' km/h' : ' mph', step: 0.1, min: 0, max: metric() ? 30 : 18.6, digits: 1, value: speed, data: v => (metric() ? { kph: v } : { mph: v }) };
			}
		},
		render(r) {
			this.entry = '';
			this.pending = null;
			const cfg = this.config(r.metric);
			const keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '-', '0', '.'];
			return `
				<div class="control">
					${topbar(backNav())}
					<div class="control-body">
						<section class="readout">
							<span class="label">${esc(cfg.label)} <span class="muted">${esc(cfg.min)} – ${esc(cfg.max)}${esc(cfg.unit)}</span></span>
							<span class="current">0</span>
							<span class="entry"></span>
							<div class="steppers">
								<button class="round minus" data-adjust="-1" type="button" aria-label="Decrease">−</button>
								<button class="round" data-adjust="1" type="button" aria-label="Increase">+</button>
							</div>
						</section>
						<section class="keys" aria-label="Keypad">
							${keys.map(k => `<button type="button" data-key="${k}">${k}</button>`).join('')}
							<button type="button" class="cancel" data-key="Cancel">Cancel</button>
							<button type="button" class="go" data-key="Go">Set</button>
						</section>
					</div>
				</div>`;
		},
		mount(root, r) {
			const cfg = this.config(r.metric);
			root.querySelectorAll('[data-adjust]').forEach(b => b.addEventListener('click', () => this.adjust(cfg, +b.dataset.adjust)));
			root.querySelectorAll('[data-key]').forEach(b => b.addEventListener('click', () => this.key(cfg, b.dataset.key)));
			const onKey = e => {
				const map = { ArrowUp: '+', ArrowRight: '+', ArrowDown: '-adj', ArrowLeft: '-adj', Escape: 'Cancel', Enter: 'Go', Backspace: 'Back' };
				const action = map[e.key] || (/^[0-9.-]$/.test(e.key) ? e.key : null);
				if (!action) return;
				e.preventDefault();
				if (action === '+') this.adjust(cfg, 1);
				else if (action === '-adj') this.adjust(cfg, -1);
				else if (action === 'Back') { this.entry = this.entry.slice(0, -1); update(); }
				else this.key(cfg, action);
			};
			window.addEventListener('keydown', onKey);
			window.addEventListener('hashchange', () => window.removeEventListener('keydown', onKey), { once: true });
		},
		update(root, r) {
			const cfg = this.config(r.metric);
			const shown = this.pending && Date.now() - this.pending.at < 3000 ? this.pending.value : cfg.value();
			setText(root, '.current', fixed(shown, cfg.digits));
			setText(root, '.entry', this.entry ? `${this.entry}${cfg.unit}` : '');
		},
		clamp(cfg, v) {
			return Math.round(Math.min(Math.max(v, cfg.min), cfg.max) * 100) / 100;
		},
		adjust(cfg, direction) {
			const base = this.pending && Date.now() - this.pending.at < 3000 ? this.pending.value : cfg.value();
			const target = this.clamp(cfg, Math.round((base + direction * cfg.step) / cfg.step) * cfg.step);
			this.pending = { value: target, at: Date.now() };
			send('control', cfg.data(target));
			update();
		},
		key(cfg, key) {
			if (key === 'Cancel') {
				location.hash = '#/';
				return;
			}
			if (key === 'Go') {
				const v = parseFloat(this.entry);
				if (Number.isFinite(v)) send('control', cfg.data(this.clamp(cfg, v)));
				location.hash = '#/';
				return;
			}
			this.entry += key;
			update();
		}
	};

	/*
	 Routes: a list of steps you can record while working out.
	 */
	views.routes = {
		render() {
			const rows = state.routes.length
				? state.routes.map((r, i) => `
					<tr>
						<td>${esc(r.name || 'Untitled')}</td>
						<td class="muted">${esc(r.length || '')}</td>
						<td class="actions">
							<a class="btn" href="#/routes/${i}">Edit</a>
							<button class="btn danger" type="button" data-delete="${i}">Delete</button>
						</td>
					</tr>`).join('')
				: '<tr><td colspan="3" class="muted">No routes yet. Add one, then record your incline changes as you go.</td></tr>';
			return `
				${topbar(backNav())}
				<div class="page">
					<div class="page-title"><h1>Routes</h1><a class="btn primary" href="#/routes/new">New route</a></div>
					<div class="card">
						<table>
							<thead><tr><th>Name</th><th>Length</th><th></th></tr></thead>
							<tbody>${rows}</tbody>
						</table>
					</div>
				</div>`;
		},
		mount(root) {
			root.querySelectorAll('[data-delete]').forEach(b => b.addEventListener('click', () => {
				const i = +b.dataset.delete;
				if (!confirm(`Delete "${state.routes[i].name || 'Untitled'}"?`)) return;
				state.routes.splice(i, 1);
				send('writeRoutes', state.routes);
			}));
		}
	};

	views.routeForm = {
		render(r) {
			const existing = r.id === 'new' ? null : state.routes[+r.id];
			const route = existing || { name: '', steps: '' };
			const unit = metric() ? 'Kilometers' : 'Miles';
			return `
				${topbar(backNav('#/routes', 'Routes'))}
				<div class="page">
					<div class="page-title"><h1>${existing ? 'Edit route' : 'New route'}</h1></div>
					<form id="routeForm" class="card">
						<div class="field">
							<label for="routeName">Name</label>
							<input id="routeName" type="text" required value="${esc(route.name)}">
						</div>
						<div class="field">
							<label for="routeSteps">Steps</label>
							<textarea id="routeSteps" rows="${Math.max(6, (route.steps || '').split('\n').length + 1)}">${esc(route.steps)}</textarea>
							<span class="help">
								One step per line: a distance or time, a colon, then what should happen. Separate several actions with commas.
								Times are HH:MM:SS. For example:
								<em>1 ${unit}: 1% Incline</em> · <em>0:30:00: 10% Incline</em> · <em>5 ${unit}: 2% Incline, 4 ${metric() ? 'KPH' : 'MPH'}</em>.
								Press <strong>Record</strong> and your incline${crossTrainer() ? ' and resistance' : ''} changes are added as you go.
							</span>
						</div>
						<div class="btn-group">
							<button type="submit" class="btn primary">Save</button>
							<button type="button" class="btn" id="recordBtn"></button>
						</div>
					</form>
				</div>`;
		},
		mount(root, r) {
			const form = root.querySelector('#routeForm');
			const name = root.querySelector('#routeName');
			const steps = root.querySelector('#routeSteps');
			const save = () => {
				let index = r.id === 'new' ? null : +r.id;
				const value = {
					name: name.value.trim() || 'Untitled',
					steps: steps.value,
					length: (steps.value.trim().split('\n').at(-1) || '').split(':')[0]
				};
				if (index === null) {
					index = state.routes.push(value) - 1;
					history.replaceState(null, '', `#/routes/${index}`);
					r.id = String(index);
				}
				else {
					state.routes[index] = value;
				}
				send('writeRoutes', state.routes);
				return index;
			};
			form.addEventListener('submit', e => {
				e.preventDefault();
				state.recording = null;
				save();
				toast('Route saved');
				this.update(root);
			});
			root.querySelector('#recordBtn').addEventListener('click', () => {
				if (state.recording) {
					state.recording = null;
					save();
					toast('Recording stopped and saved');
				}
				else {
					const index = save();
					const m = machine();
					state.recording = { index, lastIncline: m.incline, lastResistance: m.resistance };
					toast('Recording…');
				}
				this.update(root);
			});
		},
		update(root) {
			const btn = root.querySelector('#recordBtn');
			if (!btn) return;
			btn.textContent = state.recording ? '■ Stop recording' : '● Record';
			btn.classList.toggle('recording', !!state.recording);
			btn.classList.toggle('blinking', !!state.recording);
			const route = state.recording && state.routes[state.recording.index];
			const steps = root.querySelector('#routeSteps');
			if (route && steps && document.activeElement !== steps && steps.value !== route.steps) {
				steps.value = route.steps;
			}
		}
	};

	/** While recording, add a step whenever the incline (or resistance) changes. */
	function recordStep(changes) {
		const rec = state.recording;
		const route = rec && state.routes[rec.index];
		if (!route) return;
		const parts = [];
		if (changes.incline !== undefined && changes.incline !== rec.lastIncline) {
			parts.push(`${changes.incline}% Incline`);
			rec.lastIncline = changes.incline;
		}
		if (crossTrainer() && changes.resistance !== undefined && changes.resistance !== rec.lastResistance) {
			parts.push(`Resistance ${changes.resistance}`);
			rec.lastResistance = changes.resistance;
		}
		if (!parts.length) return;
		const m = machine();
		const distance = `${fixed(metric() ? m.kilometers : m.miles, 3)} ${metric() ? 'Kilometers' : 'Miles'}`;
		route.steps = (route.steps ? route.steps + '\n' : '') + `${distance}: ${parts.join(', ')}`;
		route.length = distance;
		send('writeRoutes', state.routes);
	}

	/*
	 Settings.
	 */
	const help = text => (text ? `<span class="help">${text}</span>` : '');
	const field = {
		text: (key, label, hint, attrs = '') => `
			<div class="field">
				<label for="s-${key}">${label}</label>
				<input id="s-${key}" type="text" data-setting="${key}" ${attrs}>
				${help(hint)}
			</div>`,
		number: (key, label, hint, attrs = 'step="any"') => `
			<div class="field">
				<label for="s-${key}">${label}</label>
				<input id="s-${key}" type="number" inputmode="decimal" data-setting="${key}" ${attrs}>
				${help(hint)}
			</div>`,
		toggle: (key, label, hint) => `
			<div class="field">
				<label class="switch" for="s-${key}"><span>${label}</span><input id="s-${key}" type="checkbox" role="switch" data-setting="${key}"></label>
				${help(hint)}
			</div>`,
		segmented: (key, label, options, hint) => `
			<div class="field">
				<span class="label" id="l-${key}">${label}</span>
				<div class="segmented" role="radiogroup" aria-labelledby="l-${key}">
					${options.map(([value, text]) => `<label><input type="radio" name="s-${key}" data-setting="${key}" value="${value}">${text}</label>`).join('')}
				</div>
				${help(hint)}
			</div>`,
		select: (key, label, options, hint) => `
			<div class="field">
				<label for="s-${key}">${label}</label>
				<select id="s-${key}" data-setting="${key}">
					${options.map(([value, text]) => `<option value="${value}">${esc(text)}</option>`).join('')}
				</select>
				${help(hint)}
			</div>`
	};

	views.settings = {
		render() {
			const s = state.settings;
			const c = state.current;
			const ct = crossTrainer();
			const antOptions = [['off', 'Off'], ...Object.entries(c.antProfiles)];
			return `
				${topbar(backNav())}
				<div class="page">
					<div class="page-title"><h1>Settings</h1></div>
					<div class="banner" id="restartBanner" hidden>
						<span>Some changes take effect after Zwifit restarts.</span>
						<button class="btn warn" type="button" id="restartBtn">Restart now</button>
					</div>

					<section class="card">
						<h2>Machine</h2>
						${field.segmented('machineType', 'Type', [['treadmill', 'Treadmill'], ['crossTrainer', 'Cross trainer / elliptical / stepper']],
							'Treadmills broadcast speed and incline, and apps can set both. Cross trainers add cadence and resistance.')}
						${field.text('deviceName', 'Bluetooth name', 'What apps see when they search. Leave blank for the default.', `placeholder="${esc(ct ? 'Zwifit Cross Trainer' : 'Zwifit Treadmill')}" maxlength="29"`)}
						${field.segmented('metric', 'Units', [['false', 'Miles'], ['true', 'Kilometres']])}
					</section>

					<section class="card">
						<h2>iFit <span class="status" id="ifitStatus"></span></h2>
						${s.ble
							? '<p class="muted">Connected to the machine over Bluetooth. Run <code>npm run enable-ble</code> on the Pi to pair again.</p>'
							: field.text('ip', 'Machine IP address', 'The iFit console\'s IP address. Leave blank to search the network.', 'placeholder="e.g. 192.168.1.50" autocomplete="off"')}
						${field.toggle('shutdownOnDisconnect', 'Exit when iFit disconnects', 'Zwifit exits with code 99 when the machine goes away, so the Pi can power off. See the README.')}
					</section>

					<section class="card">
						<h2>Speed &amp; cadence</h2>
						<div class="row">
							${field.number('speedOffset', 'Speed offset', 'Added to iFit\'s speed. 0.5 turns 4 into 4.5.')}
							${field.number('speedMultiplier', 'Speed multiplier', 'Multiplies iFit\'s speed. 1.1 turns 4 into 4.4.', 'step="any" min="0.01"')}
							${field.number('cadenceMultiplier', 'Cadence multiplier', ct ? 'E.g. 2 to send steps per minute from RPM.' : 'Multiplies the cadence iFit reports.', 'step="any" min="0.01"')}
						</div>
					</section>

					<section class="card">
						<h2>Bluetooth <span class="status" id="btStatus"></span></h2>
						${field.toggle('broadcastFTMS', 'Fitness Machine Service (FTMS)', 'What Zwift, Kinomap and most apps use. Lets apps set the incline' + (ct ? ' and resistance.' : ' and speed.'))}
						${field.toggle('broadcastRSC', 'Running Speed and Cadence (RSC)', 'For apps that only know about footpods, such as RunSocial.')}
					</section>

					<section class="card">
						<h2>ANT+ <span class="status" id="antStatus"></span></h2>
						${field.select('antProfile', 'Broadcast as', antOptions,
							'Needs a Garmin USB2 or USB-m ANT+ stick. Footpod suits treadmills; the bike profiles suit cross trainers.')}
						<div class="row">
							${field.number('antDeviceId', 'Device ID', 'Give each machine its own ID (1–65535).', 'min="1" max="65535" step="1"')}
							<div data-show-ant="sdm">${field.number('stepLength', 'Step length (m)', 'Estimates cadence from speed when the machine doesn\'t report it.', 'step="0.01" min="0.1"')}</div>
							<div data-show-ant="bikeSpeedCadence">${field.number('wheelCircumference', 'Wheel circumference (m)', 'Turns speed into wheel revolutions. 2.096 is a 700x23c wheel.', 'step="0.001" min="0.1"')}</div>
						</div>
					</section>

					<section class="card">
						<h2>App control (FTMS)</h2>
						<p class="help">
							Apps such as Kinomap and Zwift can change your machine through the Bluetooth FTMS control point.
							Choose what they may change, and keep requests within your machine's range. Requests are rounded to the step.
							Apps read these when they connect, so reconnect the app after changing them.
						</p>

						${field.toggle('controlIncline', 'Let apps change the incline', 'For example, Kinomap and Zwift routes follow the hills.')}
						<div class="row">
							${field.number('inclineMin', 'Min incline (%)', 'Use a negative number if your machine can decline.')}
							${field.number('inclineMax', 'Max incline (%)')}
							${field.number('inclineStep', 'Incline step (%)', 'The smallest change your machine makes.', 'step="any" min="0.1"')}
							${field.number('inclineScale', 'Incline scale (%)', '100% follows the route exactly; 50% halves every hill.', 'step="5" min="5" data-percent')}
						</div>

						${ct ? `
							${field.toggle('controlResistance', 'Let apps change the resistance')}
							<div class="row">
								${field.number('resistanceMin', 'Min resistance')}
								${field.number('resistanceMax', 'Max resistance')}
								${field.number('resistanceStep', 'Resistance step', '', 'step="any" min="0.1"')}
								${field.number('resistanceScale', 'Resistance scale (%)', 'Scales the resistance apps ask for.', 'step="5" min="5" data-percent')}
							</div>
							${field.toggle('inclineFromResistance', 'Move the incline with the resistance', 'Kinomap only changes the resistance on cross trainers. Turn this on to move the ramp too: the lowest resistance gives your min incline and the highest gives your max incline. Needs "Let apps change the incline" on.')}`
						: `
							${field.toggle('controlSpeed', 'Let apps change the speed', 'Turn this off if you want to stay in charge of the belt speed.')}
							<div class="row">
								${field.number('speedMin', 'Min speed (km/h)', '', 'step="0.1" min="0"')}
								${field.number('speedMax', 'Max speed (km/h)', 'Apps can never ask for more than this.', 'step="0.1" min="1"')}
							</div>`}
					</section>

					<section class="card">
						<h2>Troubleshooting</h2>
						${field.toggle('debug', 'Debug log', 'Logs everything apps such as Kinomap and Zwift send over Bluetooth (connections, incline and speed requests and our replies), and what goes to and from iFit. A live panel appears on the dashboard. Turn it off when you are done.')}
						<a class="btn" href="#/debug">Open debug log</a>
					</section>
				</div>`;
		},
		mount(root) {
			const s = state.settings;
			root.querySelectorAll('[data-setting]').forEach(input => {
				const key = input.dataset.setting;
				if (input.type === 'checkbox') input.checked = !!s[key];
				else if (input.type === 'radio') input.checked = String(s[key]) === input.value;
				// Scales are stored as fractions (0.5) and shown as percentages (50).
				else if (input.hasAttribute('data-percent')) input.value = Math.round((s[key] ?? 1) * 100);
				else input.value = s[key] ?? '';

				input.addEventListener('change', () => {
					let value = input.type === 'checkbox' ? input.checked : input.value;
					if (input.type === 'radio' && key === 'metric') value = value === 'true';
					if (input.hasAttribute('data-percent')) value = parseFloat(value) / 100;
					send('writeSettings', { [key]: value });
					toast('Saved');
				});
			});
			root.querySelector('#restartBtn').addEventListener('click', () => {
				send('restart');
				toast('Restarting…');
				setTimeout(() => location.reload(), 6000);
			});
		},
		update(root) {
			const c = state.current;
			const s = state.settings;
			const banner = root.querySelector('#restartBanner');
			if (banner) banner.hidden = !(c.restartNeeded && c.restartNeeded.length);
			setText(root, '#ifitStatus', c.ifit.simulated ? 'Simulator' : c.ifit.connected ? 'Connected' : 'Not connected');
			setText(root, '#btStatus', !c.bluetooth.available ? 'Not available on this computer'
				: c.bluetooth.clients.length ? `${c.bluetooth.clients.length} app(s) connected` : c.bluetooth.advertising ? 'Advertising' : '');
			const ant = c.ant;
			setText(root, '#antStatus', s.antProfile === 'off' ? 'Off'
				: !ant.available ? 'Library not installed'
					: !ant.stickConnected ? 'Waiting for a stick'
						: ant.broadcasting ? `Broadcasting · ID ${ant.deviceId}` : 'Stick ready');
			root.querySelectorAll('[data-show-ant]').forEach(el => {
				el.hidden = el.dataset.showAnt !== s.antProfile;
			});
		}
	};

	/*
	 Debug log: a live panel on the dashboard and keypad, and a full page.
	 */
	const SOURCE_LABELS = { bluetooth: 'BT', ifit: 'iFit', web: 'Web', ant: 'ANT+' };

	function showDebugPanel() {
		const r = route().name;
		return !!(state.current && state.current.debug) && (r === 'dashboard' || r === 'control');
	}

	function time(at) {
		const d = new Date(at);
		return d.toLocaleTimeString([], { hour12: false }) + '.' + String(d.getMilliseconds()).padStart(3, '0');
	}

	function details(entry) {
		if (entry.details === undefined) return '';
		return typeof entry.details === 'string' ? entry.details : JSON.stringify(entry.details);
	}

	function logRow(entry) {
		return `
			<li class="log-${esc(entry.source)}">
				<span class="log-time">${time(entry.at)}</span>
				<span class="log-source">${esc(SOURCE_LABELS[entry.source] || entry.source)}</span>
				<span class="log-message">${esc(entry.message)}${entry.details !== undefined ? `<code>${esc(details(entry))}</code>` : ''}</span>
			</li>`;
	}

	function renderDebug() {
		// Floating panel.
		let panel = document.querySelector('.debug-panel');
		if (!showDebugPanel()) {
			panel?.remove();
		}
		else {
			if (!panel) {
				panel = document.createElement('aside');
				panel.className = 'debug-panel';
				panel.setAttribute('aria-label', 'Live debug log');
				panel.innerHTML = `
					<header>
						<span class="dot on"></span><strong>Debug</strong><span class="muted">live</span>
						<a href="#/debug">Full log</a>
						<button type="button" class="toggle" aria-label="Collapse or expand"></button>
					</header>
					<ol class="log"></ol>`;
				panel.querySelector('.toggle').addEventListener('click', () => {
					state.debugPanelOpen = !state.debugPanelOpen;
					localStorage.setItem('zwifit.debugPanel', state.debugPanelOpen ? 'open' : 'closed');
					renderDebug();
				});
				document.body.append(panel);
			}
			panel.classList.toggle('collapsed', !state.debugPanelOpen);
			panel.querySelector('.toggle').textContent = state.debugPanelOpen ? '–' : '+';
			const list = panel.querySelector('.log');
			list.innerHTML = state.debugLog.length
				? state.debugLog.slice(-8).reverse().map(logRow).join('')
				: '<li class="muted">Waiting for apps to connect…</li>';
		}
		// Full page.
		if (route().name === 'debug') {
			views.debug.update($view);
		}
	}

	views.debug = {
		render() {
			return `
				${topbar(backNav())}
				<div class="page wide">
					<div class="page-title">
						<h1>Debug log</h1>
						<div class="btn-group" style="margin:0">
							<button class="btn" type="button" id="downloadLog">Download</button>
							<button class="btn danger" type="button" id="clearLog">Clear</button>
						</div>
					</div>
					<p class="muted" id="debugState"></p>
					<div class="card"><ol class="log full"></ol></div>
				</div>`;
		},
		mount(root) {
			root.querySelector('#clearLog').addEventListener('click', () => send('clearDebugLog'));
			root.querySelector('#downloadLog').addEventListener('click', () => {
				const text = state.debugLog
					.map(e => `${new Date(e.at).toISOString()}\t${e.source}\t${e.message}${e.details !== undefined ? '\t' + details(e) : ''}`)
					.join('\n');
				const a = document.createElement('a');
				a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
				a.download = `zwifit-debug-${new Date().toISOString().replace(/[:.]/g, '-')}.log`;
				a.click();
				URL.revokeObjectURL(a.href);
			});
		},
		update(root) {
			const list = root.querySelector('.log.full');
			if (!list) return;
			setText(root, '#debugState', state.current.debug
				? `Logging is on. Showing the latest ${state.debugLog.length} entries, newest first.`
				: 'Logging is off. Turn on "Debug log" in Settings (or start Zwifit with --debug) to record what apps send.');
			const html = state.debugLog.length
				? state.debugLog.slice().reverse().map(logRow).join('')
				: '<li class="muted">Nothing logged yet.</li>';
			if (list.dataset.count !== String(state.debugLog.length) || !state.debugLog.length) {
				list.innerHTML = html;
				list.dataset.count = String(state.debugLog.length);
			}
		}
	};

	render();
})();
