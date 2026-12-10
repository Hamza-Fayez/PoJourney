/*
 * PO Journey - purchase order lifecycle card for D365 F&O.
 * Horizontal timeline: Created > Confirmed > Receipt > Invoice > Payment.
 * Dates and documents sit above each circle, highlighted amounts below.
 *
 * Motion: real springs (simulated once, played through CSS linear()) on the
 * Web Animations API, a line that travels circle to circle, scramble-decoded
 * text, and a quiet "live" state once everything has landed.
 *
 * One file, two hosts:
 *   - Standalone:  PoJourney.render(element, data, { onOpen: fn, onClose: fn })
 *   - D365 F&O:    registers $dyn.controls.PoJourneyControl (extensible control)
 * No dependencies, ES5.
 */
(function (global) {
    'use strict';

    var I18N = {
        en: {
            dir: 'ltr', amountsIn: 'Amounts in', details: 'Details', total: 'Total',
            remaining: 'Remaining', notPosted: 'Not posted', more: '+{n} more',
            stages: {
                created:      { pending: 'Created',       partial: 'Created',            done: 'Created' },
                confirmation: { pending: 'Not confirmed', partial: 'Confirmed',          done: 'Confirmed' },
                receipt:      { pending: 'Receipt',       partial: 'Received partially', done: 'Fully received' },
                invoice:      { pending: 'Invoice',       partial: 'Invoiced partially', done: 'Fully invoiced' },
                payment:      { pending: 'Payment',       partial: 'Paid partially',     done: 'Fully paid', warn: 'Payment overdue' }
            },
            doneLbl: { receipt: 'Received', invoice: 'Invoiced', payment: 'Paid' },
            insight: {
                lateDelivery:    'Delivery is {days} days late. {amount} not received yet.',
                overInvoiced:    'Invoiced amount exceeds received value by {amount}. Check 3-way matching.',
                pendingInvoices: '{count} vendor invoice(s) saved but not posted.',
                overduePayment:  '{amount} is overdue since {date}.',
                rejected:        'The purchase order was rejected in approval.',
                allDone:         'Fully received, invoiced and paid.'
            }
        },
        ar: {
            dir: 'rtl', amountsIn: 'المبالغ بعملة', details: 'التفاصيل', total: 'الإجمالي',
            remaining: 'باقي', notPosted: 'غير مرحّلة', more: '+{n} أخرى',
            stages: {
                created:      { pending: 'إنشاء الأمر',    partial: 'إنشاء الأمر',  done: 'إنشاء الأمر' },
                confirmation: { pending: 'لم يتم التأكيد', partial: 'تم التأكيد',   done: 'تم التأكيد' },
                receipt:      { pending: 'الاستلام',       partial: 'استلام جزئي', done: 'تم الاستلام بالكامل' },
                invoice:      { pending: 'الفوترة',        partial: 'فوترة جزئية', done: 'تمت الفوترة بالكامل' },
                payment:      { pending: 'السداد',         partial: 'سداد جزئي',   done: 'تم السداد بالكامل', warn: 'سداد متأخر' }
            },
            doneLbl: { receipt: 'تم استلام', invoice: 'تمت فوترة', payment: 'تم سداد' },
            insight: {
                lateDelivery:    'التوريد متأخر {days} يوم. لم يتم استلام {amount}.',
                overInvoiced:    'المفوتر أكبر من المستلم بقيمة {amount}. راجع المطابقة الثلاثية.',
                pendingInvoices: '{count} فاتورة مورد محفوظة ولم تُرحّل.',
                overduePayment:  '{amount} متأخرة السداد منذ {date}.',
                rejected:        'تم رفض أمر الشراء في دورة الاعتماد.',
                allDone:         'تم الاستلام والفوترة والسداد بالكامل.'
            }
        }
    };

    var ICON = { ok: '✓', warn: '!', risk: '!', info: 'i' };
    var MAX_ENTRIES = 3;
    var NF = (global.Intl && Intl.NumberFormat)
        ? new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : null;

    function fmt(v) { v = Number(v) || 0; return NF ? NF.format(v) : v.toFixed(2); }
    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) { e.className = cls; }
        if (text !== undefined && text !== null) { e.textContent = text; }
        return e;
    }
    function stateOf(s) {
        if (s.state) { return s.state; }
        var p = Number(s.pct) || 0;
        return p >= 100 ? 'done' : (p > 0 ? 'partial' : 'pending');
    }
    function hasAmounts(s) { return s.base !== undefined && s.base !== null; }
    function list(nodes) { return Array.prototype.slice.call(nodes); }

    /* =====================================================================
       Motion engine
       ===================================================================== */

    // Fluent "decelerate": fast out, slow in. Used for everything that is not a spring.
    var EASE_OUT = 'cubic-bezier(0.1, 0.9, 0.2, 1)';
    // The line moving between two circles: eases out of one, into the next.
    var EASE_TRAVEL = 'cubic-bezier(0.5, 0, 0.2, 1)';

    var supportsLinear = !!(global.CSS && CSS.supports && CSS.supports('transition-timing-function', 'linear(0, 1)'));
    var springCache = {};

    /**
     * A real damped spring, simulated once and replayed by the browser:
     * the samples become a CSS linear() easing and the settle time becomes the duration.
     * Lower damping = more overshoot. Returns { easing, duration }.
     */
    function spring(stiffness, damping) {
        var key = stiffness + '/' + damping;
        if (springCache[key]) { return springCache[key]; }

        var x = 0, v = 0, t = 0, dt = 1 / 240, samples = [0], still = 0;
        while (t < 3) {
            v += (-stiffness * (x - 1) - damping * v) * dt;
            x += v * dt;
            t += dt;
            samples.push(x);
            if (Math.abs(1 - x) < 0.001 && Math.abs(v) < 0.01) { if (++still > 10) { break; } } else { still = 0; }
        }
        var points = [], n = 48;
        for (var i = 0; i <= n; i++) {
            points.push(+samples[Math.round(i / n * (samples.length - 1))].toFixed(4));
        }
        points[n] = 1;

        var result = supportsLinear
            ? { easing: 'linear(' + points.join(', ') + ')', duration: Math.round(t * 1000) }
            : { easing: 'cubic-bezier(0.34, 1.45, 0.64, 1)', duration: Math.round(Math.min(t, 0.65) * 1000) };
        springCache[key] = result;
        return result;
    }

    // stiffness, damping
    var SPRING = {
        enter: [230, 26],   // the whole card materialising
        pop:   [520, 17],   // a circle landing: one visible overshoot
        soft:  [300, 26],   // text settling into place
        hover: [600, 20]    // circle under the pointer
    };

    var T = {
        trackDraw: 900,     // grey track drawing itself
        firstStage: 700,    // when the first circle lands
        dwell: 400,         // reading time at a circle before the line moves on
        segment: 700,       // line travelling from one circle to the next
        ring: 900           // ring filling to its percentage
    };

    /* Scramble text: every digit/letter flickers through random glyphs and settles
       on the real one, left to right. Separators (. , - / : space) stay still. */
    var DIGITS = '0123456789', LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
    var ARABIC = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي';
    function pick(set) { return set.charAt((Math.random() * set.length) | 0); }
    function randomLike(ch) {
        if (/[0-9]/.test(ch)) { return pick(DIGITS); }
        if (/[A-Za-z]/.test(ch)) { return pick(LETTERS); }
        if (/[ء-ي]/.test(ch)) { return pick(ARABIC); }
        return ch;
    }
    /** Element whose text decodes when it is revealed. */
    function sc(tag, cls, text) {
        var e = el(tag, cls, text);
        e.setAttribute('data-scr', text === undefined || text === null ? '' : String(text));
        return e;
    }

    /* =====================================================================
       Journey
       ===================================================================== */

    function Journey(root, data, opts) {
        this.root = root;
        this.data = data || { po: {}, stages: [] };
        this.opts = opts || {};
        this.t = I18N[this.data.lang] || I18N.en;
        this.timers = [];
        this.frames = [];
        this.anims = [];
        this.build();
        this.play();
    }

    Journey.prototype.after = function (ms, fn) {
        this.timers.push(setTimeout(fn, ms));
    };

    /** requestAnimationFrame tween for things CSS cannot animate (text). */
    Journey.prototype.tween = function (ms, step) {
        var self = this, start = null;
        var frame = function (ts) {
            if (start === null) { start = ts; }
            var p = Math.min(1, (ts - start) / ms);
            step(1 - Math.pow(1 - p, 3));
            if (p < 1) { self.frames.push(requestAnimationFrame(frame)); }
        };
        this.frames.push(requestAnimationFrame(frame));
    };

    /**
     * Web Animations API wrapper. Everything is scheduled up front with a delay;
     * fill "backwards" holds the first keyframe until the animation starts and then
     * hands the element back to CSS (so hover transitions keep working).
     */
    Journey.prototype.anim = function (node, keyframes, o) {
        if (!node || !node.animate) { return null; }
        var timing = { delay: o.delay || 0, fill: o.fill || 'backwards' };
        if (o.spring) {
            var s = spring(SPRING[o.spring][0], SPRING[o.spring][1]);
            timing.duration = s.duration;
            timing.easing = s.easing;
        } else {
            timing.duration = o.duration || 400;
            timing.easing = o.easing || EASE_OUT;
        }
        var a = node.animate(keyframes, timing);
        this.anims.push(a);
        return a;
    };

    Journey.prototype.scramble = function (node, delayMs) {
        var self = this, text = node.getAttribute('data-scr') || '';
        // long sentences settle in the same time as short ones
        var step = Math.min(30, 720 / Math.max(1, text.length));
        if (!text) { return; }

        node.textContent = '';
        var cells = String(text).split('').map(function (ch, i) {
            var fixed = randomLike(ch) === ch && !/[0-9A-Za-zء-ي]/.test(ch);
            var span = el('span', fixed ? 'poj-c ok' : 'poj-c', fixed ? ch : randomLike(ch));
            node.appendChild(span);
            return { el: span, to: ch, done: fixed, tick: 0, at: (delayMs || 0) + 110 + i * step + Math.random() * 240 };
        });

        var start = null;
        var frame = function (ts) {
            if (start === null) { start = ts; }
            var t = ts - start, left = 0;
            cells.forEach(function (c) {
                if (c.done) { return; }
                if (t >= c.at) {
                    c.done = true;
                    c.el.textContent = c.to;
                    c.el.className = 'poj-c ok';
                } else {
                    left++;
                    if (t >= c.tick) { c.el.textContent = randomLike(c.to); c.tick = t + 55; }
                }
            });
            // Back to plain text at the end, so Arabic letters join again.
            if (left) { self.frames.push(requestAnimationFrame(frame)); } else { node.textContent = text; }
        };
        this.frames.push(requestAnimationFrame(frame));
    };

    Journey.prototype.stop = function () {
        this.timers.forEach(clearTimeout);
        this.frames.forEach(function (f) { cancelAnimationFrame(f); });
        this.anims.forEach(function (a) { try { a.cancel(); } catch (e) { /* already gone */ } });
        this.timers = [];
        this.frames = [];
        this.anims = [];
    };

    Journey.prototype.destroy = function () {
        this.stop();
        this.dropKey();
        this.root.innerHTML = '';
    };

    Journey.prototype.dropKey = function () {
        if (this.onKey) { document.removeEventListener('keydown', this.onKey, true); this.onKey = null; }
    };

    /* ---------------- DOM ---------------- */

    Journey.prototype.build = function () {
        var self = this, d = this.data, t = this.t, po = d.po || {}, stages = d.stages || [];
        this.root.innerHTML = '';

        var wrap = el('div', 'poj');
        wrap.setAttribute('dir', t.dir);
        var hover = spring(SPRING.hover[0], SPRING.hover[1]);
        wrap.style.setProperty('--spring', hover.easing);
        wrap.style.setProperty('--spring-ms', hover.duration + 'ms');
        this.wrap = wrap;

        // header: "PO xx" + close
        var head = el('div', 'poj-head');
        this.headEl = head;
        var title = el('div');
        this.idEl = sc('div', 'poj-id', po.id || '');
        title.appendChild(this.idEl);
        var sub = [po.vendorAccount, po.vendor].filter(Boolean).join(' : ');
        if (po.status) { sub += '   |   ' + po.status; }
        if (po.currency) { sub += '   |   ' + t.amountsIn + ' ' + po.currency; }
        this.subEl = sc('div', 'poj-sub', sub);
        title.appendChild(this.subEl);
        head.appendChild(title);
        if (this.opts.onClose) {
            var x = el('button', 'poj-close', '✕');
            x.type = 'button';
            x.setAttribute('aria-label', 'Close');
            x.onclick = function () { self.opts.onClose(); };
            head.appendChild(x);
            // Esc closes the card wherever the focus is; the listener removes itself once the card is gone
            this.dropKey();
            this.onKey = function (e) {
                if (!document.body.contains(wrap)) { self.dropKey(); return; }
                if (e.key === 'Escape') { e.stopPropagation(); self.opts.onClose(); }
            };
            document.addEventListener('keydown', this.onKey, true);
            wrap.tabIndex = -1;
            setTimeout(function () { if (document.body.contains(wrap)) { wrap.focus({ preventScroll: true }); } }, 0);
        }
        wrap.appendChild(head);

        // timeline
        var flow = el('div', 'poj-flow');
        flow.style.gridTemplateColumns = 'repeat(' + stages.length + ', minmax(var(--col, 196px), 1fr))';
        var rail = el('div', 'poj-rail');
        rail.style.insetInlineStart = (50 / stages.length) + '%';
        rail.style.insetInlineEnd = (50 / stages.length) + '%';
        this.railEl = rail;
        this.railFill = el('div', 'poj-rail-fill');
        this.comet = el('div', 'poj-comet');
        this.railFill.appendChild(this.comet);
        rail.appendChild(this.railFill);
        flow.appendChild(rail);

        this.cols = stages.map(function (s) {
            var c = self.buildCol(s);
            flow.appendChild(c.el);
            return c;
        });
        var scroller = el('div', 'poj-scroll');
        scroller.appendChild(flow);
        wrap.appendChild(scroller);

        // insights
        this.insightsEl = el('div', 'poj-insights');
        wrap.appendChild(this.insightsEl);

        this.root.appendChild(wrap);
    };

    Journey.prototype.buildCol = function (s) {
        var self = this, t = this.t, po = this.data.po || {};
        var state = stateOf(s);
        var names = t.stages[s.id] || { pending: s.id, partial: s.id, done: s.id };
        var c = { stage: s, state: state };
        var col = el('div', 'poj-col');
        c.el = col;

        // above the circle: title, date, documents
        var top = el('div', 'poj-top');
        top.appendChild(sc('div', 'poj-title', names[state] || names.partial));
        if (s.date) { top.appendChild(sc('div', 'poj-date', s.date)); }
        var docs = s.docs || [];
        if (s.id !== 'created' && s.id !== 'confirmation') {
            docs.slice(0, MAX_ENTRIES).forEach(function (doc) {
                var row = el('div', 'poj-entry');
                row.title = doc.no || '';
                row.appendChild(sc('span', 'poj-entry-date', doc.date || doc.no || ''));
                if (doc.note === 'pending') {
                    row.appendChild(sc('span', 'poj-entry-tag', t.notPosted));
                } else if (doc.amount !== undefined && doc.amount !== null) {
                    row.appendChild(sc('b', null, fmt(doc.amount)));
                }
                top.appendChild(row);
            });
            if (docs.length > MAX_ENTRIES) {
                top.appendChild(sc('div', 'poj-entry poj-entry-more', t.more.replace('{n}', docs.length - MAX_ENTRIES)));
            }
        }
        col.appendChild(top);

        // circle
        var dot = el('div', 'poj-dot');
        dot.innerHTML =
            '<span class="poj-ripple"></span>' +
            '<svg class="poj-dot-ring" viewBox="0 0 48 48" aria-hidden="true">' +
            '<circle class="poj-dot-bg" cx="24" cy="24" r="21"/>' +
            '<circle class="poj-dot-fg" cx="24" cy="24" r="21" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/>' +
            '</svg>' +
            '<span class="poj-dot-pct"></span>' +
            '<svg class="poj-dot-icon" viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="' +
            (state === 'warn' ? 'M12 6v8M12 17.5v.5' : 'M6 12.5l4 4L18 8') + '"/></svg>';
        c.dot = dot;
        c.ripple = dot.querySelector('.poj-ripple');
        c.fg = dot.querySelector('.poj-dot-fg');
        c.pct = dot.querySelector('.poj-dot-pct');
        col.appendChild(dot);

        // below the circle: highlighted amounts + details
        // Every stage gets the same two-row block (label left, figure right), so figures
        // and Details buttons line up across the whole card whatever a stage has to show.
        var bottom = el('div', 'poj-bottom');
        var rows = el('div', 'poj-rows');
        var figure = function (cls, label, value) {
            var row = el('div', 'poj-hl ' + cls);
            row.appendChild(sc('span', null, label));
            row.appendChild(sc('b', null, value));
            rows.appendChild(row);
        };
        if (s.id === 'created') {
            figure('is-total', t.total, fmt(po.total));
            if (s.meta) { rows.appendChild(sc('div', 'poj-meta', s.meta)); }
        } else if (hasAmounts(s)) {
            figure('is-' + (state === 'done' ? 'done' : 'partial'), t.doneLbl[s.id] || '', fmt(s.done));
            var rest = (Number(s.base) || 0) - (Number(s.done) || 0);
            if (rest > 0.005) { figure('is-rest' + (state === 'warn' ? ' is-late' : ''), t.remaining, fmt(rest)); }
        } else if (s.meta) {
            rows.appendChild(sc('div', 'poj-meta is-doc', s.meta));
        }
        bottom.appendChild(rows);
        var btn = el('button', 'poj-btn', t.details);
        btn.type = 'button';
        btn.onclick = function () { if (self.opts.onOpen) { self.opts.onOpen(s.id, s); } };
        bottom.appendChild(btn);
        col.appendChild(bottom);

        c.topItems = list(top.children);
        c.chips = list(bottom.querySelectorAll('.poj-hl, .poj-meta'));
        c.btn = btn;
        c.texts = list(col.querySelectorAll('[data-scr]'));
        return c;
    };

    /** Rows take their space from the start (the card never changes size) and appear at time `at`. */
    Journey.prototype.renderInsights = function (at) {
        var self = this, items = this.data.insights || [], cur = (this.data.po || {}).currency || '';
        this.insightsEl.innerHTML = '';
        items.forEach(function (ins, k) {
            var level = ins.level || 'info';
            var tpl = self.t.insight[ins.code] || ins.text || '';
            var text = tpl.replace(/\{(\w+)\}/g, function (m, key) {
                var v = ins[key];
                if (v === undefined || v === null) { return ''; }
                return key === 'amount' ? fmt(v) + ' ' + cur : String(v);
            });
            var row = el('div', 'poj-insight is-' + level);
            row.appendChild(el('span', 'poj-insight-ico', ICON[level] || 'i'));
            var msg = sc('span', null, text);
            row.appendChild(msg);
            self.insightsEl.appendChild(row);
            self.anim(row, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
                { delay: at + k * 110, spring: 'soft' });
            self.after(at + k * 110, function () { self.scramble(msg, 0); });
        });
    };

    /* ---------------- choreography ---------------- */

    Journey.prototype.play = function () {
        var self = this, cols = this.cols, n = cols.length;
        this.stop();
        this.insightsEl.innerHTML = '';
        this.railFill.style.width = '0%';
        this.railFill.classList.remove('is-live');
        cols.forEach(function (c) { c.el.className = 'poj-col'; c.pct.textContent = ''; });

        // 1. the card materialises, the header decodes
        this.anim(this.wrap,
            [{ opacity: 0, transform: 'translateY(14px)', filter: 'blur(6px)' }, { opacity: 1, transform: 'none', filter: 'blur(0px)' }],
            { spring: 'enter' });
        this.anim(this.headEl, [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }],
            { delay: 120, duration: 500 });
        this.after(120, function () { self.scramble(self.idEl, 0); self.scramble(self.subEl, 140); });

        // 2. the dashed track draws itself from the first circle to the last
        this.anim(this.railEl, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }],
            { delay: 280, duration: T.trackDraw });

        // 3. the line travels circle to circle; each circle lands, its text decodes
        var reached = 0;
        cols.forEach(function (c, i) { if (c.state !== 'pending') { reached = i; } });

        var t = T.firstStage;
        cols.forEach(function (c, i) {
            if (i > 0) {
                if (i <= reached) {
                    t += T.dwell;
                    self.travel(i, t);
                    t += T.segment;
                } else {
                    t += 220;
                }
            }
            self.arrive(c, t);
        });

        // 4. insights slide in, then the card settles into its live state
        this.renderInsights(t + 950);
        this.after(t + 950, function () { self.goLive(); });
    };

    /** The solid line grows from circle i-1 to circle i, led by a small comet. */
    Journey.prototype.travel = function (i, at) {
        var n = this.cols.length;
        var from = (i - 1) / (n - 1) * 100, to = i / (n - 1) * 100;
        this.anim(this.railFill, [{ width: from + '%' }, { width: to + '%' }],
            { delay: at, duration: T.segment, easing: EASE_TRAVEL, fill: 'forwards' });
        this.anim(this.comet,
            [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }],
            { delay: at, duration: T.segment + 120, easing: 'linear', fill: 'none' });
    };

    /** A circle lands at time `at`: pop, ripple, ring fill, then the text around it. */
    Journey.prototype.arrive = function (c, at) {
        var self = this, rtl = this.t.dir === 'rtl', s = c.stage;
        var target = Math.min(100, Math.max(0, Number(s.pct) || 0));
        var started = c.state !== 'pending';
        var settles = c.state === 'done' || c.state === 'warn';

        this.anim(c.dot, [{ opacity: 0.3, transform: 'scale(0.6)' }, { opacity: 1, transform: 'scale(1)' }],
            { delay: at, spring: started ? 'pop' : 'soft' });
        if (started) {
            this.anim(c.ripple, [{ opacity: 0.5, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(2.2)' }],
                { delay: at + 40, duration: 900, fill: 'none' });
        }

        // the ring sweeps round; a finished stage then turns solid and draws its check
        this.anim(c.fg, [{ strokeDashoffset: 100 }, { strokeDashoffset: 100 - target }],
            { delay: at + 100, duration: settles ? 650 : T.ring, fill: 'both' });
        this.after(at, function () { c.el.className = 'poj-col is-in ' + (settles ? 'is-filling' : 'is-' + c.state); });
        if (settles) {
            this.after(at + 720, function () { c.el.className = 'poj-col is-in is-' + c.state; });
            this.anim(c.dot, [{ transform: 'scale(1)' }, { transform: 'scale(1.12)', offset: 0.35 }, { transform: 'scale(1)' }],
                { delay: at + 720, duration: 520, fill: 'none' });
        }
        if (c.state === 'partial') {
            this.after(at + 100, function () {
                self.tween(T.ring, function (p) { c.pct.textContent = Math.round(target * p) + '%'; });
            });
        }

        // text above drops into place and sharpens as it lands
        c.topItems.forEach(function (node, k) {
            self.anim(node,
                [{ opacity: 0, transform: 'translateY(-12px)', filter: 'blur(3px)' }, { opacity: 1, transform: 'none', filter: 'blur(0px)' }],
                { delay: at + 80 + k * 70, spring: 'soft' });
        });
        // highlights below wipe open from the reading side
        c.chips.forEach(function (node, k) {
            self.anim(node,
                [{ clipPath: rtl ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }],
                { delay: at + 280 + k * 100, duration: 560 });
        });
        this.anim(c.btn, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
            { delay: at + 460, spring: 'soft' });

        // and every piece of text decodes
        c.texts.forEach(function (node, k) {
            var inChip = node.parentNode.className.indexOf('poj-hl') !== -1 || node.className.indexOf('poj-meta') !== -1;
            self.after(at + (inChip ? 300 : 80) + k * 40, function () { self.scramble(node, 0); });
        });
    };

    /** After everything has landed: light keeps running along the line, the open stage breathes. */
    Journey.prototype.goLive = function () {
        this.railFill.classList.add('is-live');
        for (var i = 0; i < this.cols.length; i++) {
            if (this.cols[i].state !== 'done') { this.cols[i].el.classList.add('is-current'); break; }
        }
    };

    /* ---------------- public API ---------------- */

    var api = {
        render: function (root, data, opts) { return new Journey(root, data, opts); },
        spring: spring,
        i18n: I18N
    };
    global.PoJourney = api;

    /* ---------------- D365 F&O extensible control ---------------- */

    if (global.$dyn && global.$dyn.controls) {
        var $dyn = global.$dyn;
        $dyn.ui.defaults.PoJourneyControl = { Data: '' };

        $dyn.controls.PoJourneyControl = function (props, element) {
            var self = this, journey = null, shown = null;
            $dyn.ui.Control.apply(this, arguments);
            $dyn.ui.applyDefaults(this, props, $dyn.ui.defaults.PoJourneyControl);
            var host = props._element || element;

            $dyn.observe(self.Data, function (json) {
                var parsed;
                if (!json || json === shown) { return; }
                try { parsed = JSON.parse(json); } catch (e) { return; }
                shown = json;
                if (journey) { journey.destroy(); }
                journey = api.render(host, parsed, {
                    onOpen: function (stageId) { $dyn.callFunction(self.OpenStage, self, { _stageId: stageId }); },
                    onClose: function () { $dyn.callFunction(self.CloseCard, self, {}); }
                });
            });
        };

        $dyn.controls.PoJourneyControl.prototype = $dyn.extendPrototype($dyn.ui.Control.prototype, {});
    }
})(window);
