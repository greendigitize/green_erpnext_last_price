import frappe
from frappe.utils import cint

# History sources per side: only submitted documents count (returns excluded).
SOURCES = {
	"selling": [
		{"parent": "Sales Invoice", "child": "Sales Invoice Item", "party": "customer",
			"party_name": "customer_name", "date": "posting_date", "time": "posting_time", "is_return": True},
	],
	"buying": [
		{"parent": "Purchase Invoice", "child": "Purchase Invoice Item", "party": "supplier",
			"party_name": "supplier_name", "date": "posting_date", "time": "posting_time", "is_return": True},
		{"parent": "Purchase Receipt", "child": "Purchase Receipt Item", "party": "supplier",
			"party_name": "supplier_name", "date": "posting_date", "time": "posting_time", "is_return": True},
		{"parent": "Purchase Order", "child": "Purchase Order Item", "party": "supplier",
			"party_name": "supplier_name", "date": "transaction_date", "time": None, "is_return": False},
	],
}


def _sources(side):
	return [s for s in (SOURCES.get(side) or SOURCES["selling"]) if frappe.has_permission(s["parent"], "read")]


def _can_read(side):
	return bool(_sources(side))


def _history(side, item_code, party=None, company=None, limit=10, uom=None):
	sources = _sources(side)
	if not sources:
		return []

	values = {"item_code": item_code}
	if party:
		values["party"] = party
	if company:
		values["company"] = company
	if uom:
		values["uom"] = uom

	parts = []
	for i, src in enumerate(sources):
		values["pt%d" % i] = src["parent"]
		conditions = ["p.docstatus = 1", "c.parenttype = %(pt{0})s".format(i), "c.item_code = %(item_code)s"]
		if src["is_return"]:
			conditions.append("p.is_return = 0")
		if party:
			conditions.append("p.`{0}` = %(party)s".format(src["party"]))
		if company:
			conditions.append("p.company = %(company)s")
		if uom:
			conditions.append("c.uom = %(uom)s")
		time_expr = "p.`{0}`".format(src["time"]) if src["time"] else "'00:00:00'"
		parts.append(
			"""
			select
				%(pt{i})s as doctype, p.name as invoice, p.`{date}` as posting_date,
				{time_expr} as posting_time, p.creation as creation,
				p.`{party}` as party, p.`{party_name}` as party_name,
				p.currency, p.conversion_rate,
				c.qty, c.uom, c.conversion_factor,
				c.rate, c.base_rate, c.price_list_rate, c.discount_percentage
			from `tab{child}` c
			inner join `tab{parent}` p on p.name = c.parent
			where {conditions}
			""".format(
				i=i,
				date=src["date"],
				time_expr=time_expr,
				party=src["party"],
				party_name=src["party_name"],
				child=src["child"],
				parent=src["parent"],
				conditions=" and ".join(conditions),
			)
		)

	query = "select * from ({0}) h order by h.posting_date desc, h.posting_time desc, h.creation desc limit {1}".format(
		" union all ".join(parts), cint(limit)
	)
	return frappe.db.sql(query, values, as_dict=True)


@frappe.whitelist()
def get_last_rate(item_code, party, company=None, uom=None, side="selling"):
	"""Last invoice rate of this item for this customer/supplier in the same UOM."""
	if not item_code or not party or not uom or not _can_read(side):
		return None
	rows = _history(side, item_code, party, company, 1, uom)
	return rows[0] if rows else None


@frappe.whitelist()
def get_price_history(item_code, party=None, company=None, limit=10, side="selling"):
	if not item_code:
		return {}
	if not _can_read(side):
		frappe.throw(
			"You do not have permission to see price history.",
			frappe.PermissionError,
		)

	limit = min(max(cint(limit) or 10, 1), 50)
	item = (
		frappe.db.get_value(
			"Item",
			item_code,
			["item_name", "stock_uom", "last_purchase_rate", "valuation_rate"],
			as_dict=True,
		)
		or {}
	)
	return {
		"item": item,
		"party_history": _history(side, item_code, party, company, limit) if party else [],
		"all_history": _history(side, item_code, None, company, limit),
	}
