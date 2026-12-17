// Green ERPNext Last Price - Green Digitize
// 1) Item/UOM select karne par USI customer (ya supplier) ka USI UOM ka last rate chupchaap load
// 2) Qty / price list badalne par bhi woh rate wapas qaim rehta hai (native reset se nahi hilta)
// 3) User khud rate badle to notification: last price kya thi
// 4) Rate column mein ⇅ icon -> Price History popup
frappe.provide("green_erpnext_last_price");

(function () {
	const NS = green_erpnext_last_price;
	if (NS._loaded) return;
	NS._loaded = true;

	const DOCS = {
		"Quotation": { child: "Quotation Item", side: "selling" },
		"Sales Order": { child: "Sales Order Item", side: "selling" },
		"Delivery Note": { child: "Delivery Note Item", side: "selling" },
		"Sales Invoice": { child: "Sales Invoice Item", side: "selling" },
		"Supplier Quotation": { child: "Supplier Quotation Item", side: "buying" },
		"Purchase Order": { child: "Purchase Order Item", side: "buying" },
		"Purchase Receipt": { child: "Purchase Receipt Item", side: "buying" },
		"Purchase Invoice": { child: "Purchase Invoice Item", side: "buying" },
	};

	const TXT = {
		selling: {
			party: __("Customer"),
			last: __("Last sale price"),
			to_party: __("Last sales to"),
			to_all: __("Last sales to all customers"),
			none: __("No previous sale found"),
			pick: __("Select a customer first"),
		},
		buying: {
			party: __("Supplier"),
			last: __("Last purchase price"),
			to_party: __("Last purchases from"),
			to_all: __("Last purchases from all suppliers"),
			none: __("No previous purchase found"),
			pick: __("Select a supplier first"),
		},
	};

	// row name -> { target, item_code, uom, party }
	const state = {};

	// ---------- CSS ----------
	const css = `
		.grid-static-col[data-fieldname="rate"]{position:relative;}
		.glp-btn{position:absolute;left:4px;top:50%;transform:translateY(-50%);
			cursor:pointer;color:#16a34a;font-weight:700;font-size:14px;line-height:1;
			padding:2px 4px;border-radius:4px;z-index:3;user-select:none;}
		.glp-btn:hover{background:#dcfce7;}
		.glp-info{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;}
		.glp-chip{background:var(--subtle-fg,#f3f4f6);border-radius:6px;padding:4px 10px;font-size:12px;}
		.glp-chip b{color:#15803d;}
		.glp-title{font-weight:600;margin:12px 0 6px;color:#15803d;}
		.glp-table{width:100%;font-size:12px;}
		.glp-table th{background:var(--subtle-fg,#f3f4f6);font-weight:600;}
		.glp-table th,.glp-table td{padding:5px 8px;border-bottom:1px solid var(--border-color,#e5e7eb);}
		.glp-table td.num,.glp-table th.num{text-align:right;}
		.glp-empty{color:var(--text-muted,#6b7280);font-size:12px;padding:6px 0;}
	`;
	$("<style id='glp-style'>").text(css).appendTo("head");

	// ---------- helpers ----------
	function side_of(frm) {
		return (DOCS[frm.doctype] || {}).side || "selling";
	}

	function get_party(frm) {
		if (frm.doctype === "Quotation") {
			return frm.doc.quotation_to === "Customer" ? frm.doc.party_name : null;
		}
		return side_of(frm) === "buying" ? frm.doc.supplier : frm.doc.customer;
	}

	function get_party_name(frm) {
		if (side_of(frm) === "buying") return frm.doc.supplier_name || frm.doc.supplier;
		return frm.doc.customer_name || get_party(frm);
	}

	// Same UOM history rate -> document currency
	function same_uom_rate(h, frm, row) {
		const rate = h.currency === frm.doc.currency
			? flt(h.rate)
			: flt(h.base_rate) / (flt(frm.doc.conversion_rate) || 1);
		return flt(rate, precision("rate", row));
	}

	// Any UOM history rate -> current row UOM + document currency (popup "Use")
	function convert_rate(h, frm, row) {
		const hist_cf = flt(h.conversion_factor) || 1;
		const per_stock_uom = h.currency === frm.doc.currency
			? flt(h.rate) / hist_cf
			: flt(h.base_rate) / hist_cf / (flt(frm.doc.conversion_rate) || 1);
		return flt(per_stock_uom * (flt(row.conversion_factor) || 1), precision("rate", row));
	}

	function fetch_last(frm, row) {
		const party = get_party(frm);
		if (!party || !row || !row.item_code || !row.uom) return Promise.resolve(null);
		return frappe.call({
			method: "green_erpnext_last_price.api.get_last_rate",
			args: {
				item_code: row.item_code,
				party: party,
				company: frm.doc.company,
				uom: row.uom,
				side: side_of(frm),
			},
		}).then((r) => (r && r.message) || null);
	}

	// ERPNext ki apni calls (item details, UOM, pricing) khatam hone ke baad chalao
	function after_native(fn) {
		frappe.after_ajax(() => {
			setTimeout(() => frappe.after_ajax(fn), 400);
		});
	}

	function same_row(cur, st, frm) {
		return cur && st && cur.item_code === st.item_code && cur.uom === st.uom && get_party(frm) === st.party;
	}

	function put_rate(cdt, cdn, rate) {
		const cur = locals[cdt] && locals[cdt][cdn];
		if (!cur || !(rate > 0) || flt(cur.rate) === flt(rate)) return;
		frappe.model.set_value(cdt, cdn, "rate", rate);
	}

	// ---------- load last rate (silent) ----------
	function load_last_rate(frm, cdt, cdn) {
		if (frm.doc.docstatus !== 0) return;
		const row = locals[cdt] && locals[cdt][cdn];
		if (!row || !row.item_code) return;
		delete state[cdn];
		const item_code = row.item_code;
		after_native(() => {
			const cur = locals[cdt] && locals[cdt][cdn];
			if (!cur || cur.item_code !== item_code) return;
			const key = { item_code: cur.item_code, uom: cur.uom, party: get_party(frm) };
			fetch_last(frm, cur).then((h) => {
				const now = locals[cdt] && locals[cdt][cdn];
				if (!h || !same_row(now, key, frm)) return;
				if (now.pricing_rules) return; // Pricing Rule ko na chheren
				state[cdn] = Object.assign(key, { target: same_uom_rate(h, frm, now) });
				put_rate(cdt, cdn, state[cdn].target);
			});
		});
	}

	// Qty / price list rate badalne par native rate reset ho jata hai -> wapas lagao
	function keep_rate(frm, cdt, cdn) {
		if (frm.doc.docstatus !== 0 || !state[cdn]) return;
		after_native(() => {
			const st = state[cdn];
			const cur = locals[cdt] && locals[cdt][cdn];
			if (!st || !same_row(cur, st, frm) || cur.pricing_rules) return;
			put_rate(cdt, cdn, st.target);
		});
	}

	function reload_all_rows(frm) {
		const child = (DOCS[frm.doctype] || {}).child;
		(frm.doc.items || []).forEach((row) => {
			if (row.item_code) load_last_rate(frm, child, row.name);
		});
	}

	// ---------- user ne khud rate badla -> notification ----------
	$(document).on("change", 'input[data-fieldname="rate"]', function () {
		const frm = window.cur_frm;
		if (!frm || !DOCS[frm.doctype] || frm.doc.docstatus !== 0) return;
		const cdt = DOCS[frm.doctype].child;
		const cdn = $(this).closest(".grid-row").attr("data-name");
		if (!cdn || !locals[cdt] || !locals[cdt][cdn]) return;
		setTimeout(() => {
			const row = locals[cdt][cdn];
			if (!row || !row.item_code) return;
			// user ka rate ab target hai: qty badalne par bhi yahi rahega
			state[cdn] = { item_code: row.item_code, uom: row.uom, party: get_party(frm), target: flt(row.rate) };
			fetch_last(frm, row).then((h) => {
				if (!h) return;
				const cur = locals[cdt][cdn];
				const old_rate = same_uom_rate(h, frm, cur);
				if (flt(cur.rate) === old_rate) return;
				frappe.show_alert({
					message: __("Row {0}: Price changed to {1}. {2} was {3} / {4} ({5}, {6})", [
						cur.idx,
						format_currency(cur.rate, frm.doc.currency),
						TXT[side_of(frm)].last,
						format_currency(old_rate, frm.doc.currency),
						frappe.utils.escape_html(cur.uom),
						frappe.datetime.str_to_user(h.posting_date),
						frappe.utils.escape_html(h.invoice),
					]),
					indicator: "orange",
				}, 8);
			});
		}, 300);
	});

	// ---------- popup ----------
	function history_table(rows, frm, set_name, show_party) {
		const t = TXT[side_of(frm)];
		if (!rows || !rows.length) return `<div class="glp-empty">${t.none}</div>`;
		const editable = frm.doc.docstatus === 0;
		let html = `<table class="glp-table"><thead><tr>
			<th>${__("Date")}</th><th>${__("Document")}</th>
			${show_party ? `<th>${t.party}</th>` : ""}
			<th class="num">${__("Qty")}</th><th>${__("UOM")}</th>
			<th class="num">${__("Rate")}</th><th class="num">${__("Disc %")}</th>
			${editable ? "<th></th>" : ""}</tr></thead><tbody>`;
		rows.forEach((h, i) => {
			html += `<tr>
				<td>${frappe.datetime.str_to_user(h.posting_date)}</td>
				<td><a href="/app/${frappe.router.slug(h.doctype)}/${encodeURIComponent(h.invoice)}" target="_blank">${frappe.utils.escape_html(h.invoice)}</a>
					<span class="text-muted small"> ${frappe.utils.escape_html(__(h.doctype))}</span></td>
				${show_party ? `<td>${frappe.utils.escape_html(h.party_name || h.party)}</td>` : ""}
				<td class="num">${flt(h.qty)}</td>
				<td>${frappe.utils.escape_html(h.uom || "")}</td>
				<td class="num"><b>${format_currency(h.rate, h.currency)}</b></td>
				<td class="num">${flt(h.discount_percentage) ? flt(h.discount_percentage, 2) : ""}</td>
				${editable ? `<td class="num"><button class="btn btn-xs btn-default glp-use" data-i="${i}" data-set="${set_name}">${__("Use")}</button></td>` : ""}
			</tr>`;
		});
		return html + "</tbody></table>";
	}

	function show_history(frm, cdt, cdn) {
		const row = locals[cdt] && locals[cdt][cdn];
		if (!row || !row.item_code) {
			frappe.msgprint(__("Please select an Item in this row first."));
			return;
		}
		const t = TXT[side_of(frm)];
		const party = get_party(frm);
		frappe.call({
			method: "green_erpnext_last_price.api.get_price_history",
			args: { item_code: row.item_code, party: party, company: frm.doc.company, limit: 10, side: side_of(frm) },
			freeze: true,
			callback(r) {
				const d = r.message || {};
				const it = d.item || {};
				const esc = frappe.utils.escape_html;
				const stock_uom = esc(it.stock_uom || "");
				const info = `<div class="glp-info">
					<div class="glp-chip">${__("Item")}: <b>${esc(row.item_code)}</b> ${esc(it.item_name || "")}</div>
					<div class="glp-chip">${__("Last Purchase Rate")}: <b>${format_currency(it.last_purchase_rate || 0)}</b> / ${stock_uom}</div>
					<div class="glp-chip">${__("Valuation Rate")}: <b>${format_currency(it.valuation_rate || 0)}</b> / ${stock_uom}</div>
					<div class="glp-chip">${__("Current Rate")}: <b>${format_currency(row.rate || 0, frm.doc.currency)}</b> / ${esc(row.uom || "")}</div>
				</div>`;
				const html = info
					+ `<div class="glp-title">${t.to_party} ${party ? esc(get_party_name(frm)) : ""}</div>`
					+ (party ? history_table(d.party_history, frm, "party", false) : `<div class="glp-empty">${t.pick}</div>`)
					+ `<div class="glp-title">${t.to_all}</div>`
					+ history_table(d.all_history, frm, "all", true);

				const dialog = new frappe.ui.Dialog({
					title: __("Price History - Row {0}", [row.idx]),
					size: "extra-large",
					fields: [{ fieldtype: "HTML", fieldname: "body" }],
				});
				dialog.fields_dict.body.$wrapper.html(html);
				dialog.fields_dict.body.$wrapper.on("click", ".glp-use", function () {
					const list = $(this).attr("data-set") === "all" ? d.all_history : d.party_history;
					const h = list[cint($(this).attr("data-i"))];
					const cur = locals[cdt] && locals[cdt][cdn];
					if (h && cur) {
						const rate = convert_rate(h, frm, cur);
						state[cdn] = { item_code: cur.item_code, uom: cur.uom, party: get_party(frm), target: rate };
						put_rate(cdt, cdn, rate);
					}
					dialog.hide();
				});
				dialog.show();
			},
		});
	}

	// ---------- ⇅ icon in Rate column ----------
	function decorate(frm) {
		const field = frm.fields_dict.items;
		if (!field || !field.grid) return;
		const grid = field.grid;
		const cdt = grid.doctype;
		grid.wrapper.find(".grid-body .grid-row").each(function () {
			const $row = $(this);
			const cdn = $row.attr("data-name");
			if (!cdn) return;
			const $col = $row.find('.grid-static-col[data-fieldname="rate"]').first();
			if (!$col.length || $col.find(".glp-btn").length) return;
			const $btn = $(`<span class="glp-btn" title="${__("Price History")}">⇅</span>`);
			$btn.on("mousedown", (e) => { e.stopPropagation(); });
			$btn.on("click", (e) => {
				e.preventDefault();
				e.stopPropagation();
				show_history(frm, cdt, cdn);
			});
			$col.append($btn);
		});
	}

	function setup(frm) {
		const field = frm.fields_dict.items;
		if (!field || !field.grid) return;
		const grid = field.grid;

		if (grid.add_custom_button && !grid.__glp_btn) {
			grid.__glp_btn = true;
			grid.add_custom_button(__("Price History"), () => {
				const sel = grid.get_selected_children ? grid.get_selected_children() : [];
				const row = (sel && sel[0]) || (frm.cur_grid && frm.cur_grid.doc);
				if (!row) {
					frappe.msgprint(__("Tick one row first, or click the ⇅ icon in the Rate column."));
					return;
				}
				show_history(frm, row.doctype, row.name);
			});
		}

		decorate(frm);
		if (!grid.__glp_observer && window.MutationObserver) {
			let timer = null;
			grid.__glp_observer = new MutationObserver(() => {
				clearTimeout(timer);
				timer = setTimeout(() => decorate(frm), 150);
			});
			grid.__glp_observer.observe(grid.wrapper[0], { childList: true, subtree: true });
		}
	}

	// ---------- register ----------
	Object.keys(DOCS).forEach((parent) => {
		const party_field = parent === "Quotation" ? "party_name" : (DOCS[parent].side === "buying" ? "supplier" : "customer");
		const parent_events = {
			refresh(frm) { setup(frm); },
			onload_post_render(frm) { setup(frm); },
			items_remove(frm, cdt, cdn) { delete state[cdn]; },
		};
		// Customer / Supplier badla -> har row mein naye party ka last rate
		parent_events[party_field] = function (frm) { reload_all_rows(frm); };
		frappe.ui.form.on(parent, parent_events);

		frappe.ui.form.on(DOCS[parent].child, {
			item_code(frm, cdt, cdn) { load_last_rate(frm, cdt, cdn); },
			uom(frm, cdt, cdn) { load_last_rate(frm, cdt, cdn); },
			qty(frm, cdt, cdn) { keep_rate(frm, cdt, cdn); },
			conversion_factor(frm, cdt, cdn) { keep_rate(frm, cdt, cdn); },
			price_list_rate(frm, cdt, cdn) { keep_rate(frm, cdt, cdn); },
		});
	});
})();
