import frappe

# Permanent UOM column in Sales / Purchase Invoice item tables (native Property
# Setter, survives hard refresh, cache clear and bench migrate).
PROPERTY_SETTERS = [
	("Sales Invoice Item", "uom", "in_list_view", "1", "Check"),
	("Sales Invoice Item", "uom", "columns", "1", "Int"),
	("Purchase Invoice Item", "uom", "in_list_view", "1", "Check"),
	("Purchase Invoice Item", "uom", "columns", "1", "Int"),
]


def _set_property(doc_type, field_name, prop, value, property_type):
	name = frappe.db.get_value(
		"Property Setter",
		{"doc_type": doc_type, "field_name": field_name, "property": prop},
	)
	if name:
		frappe.db.set_value("Property Setter", name, "value", value)
	else:
		frappe.get_doc(
			{
				"doctype": "Property Setter",
				"doctype_or_field": "DocField",
				"doc_type": doc_type,
				"field_name": field_name,
				"property": prop,
				"value": value,
				"property_type": property_type,
			}
		).insert(ignore_permissions=True)


def after_install():
	for doc_type, field_name, prop, value, ptype in PROPERTY_SETTERS:
		if frappe.db.exists("DocType", doc_type):
			_set_property(doc_type, field_name, prop, value, ptype)
	frappe.db.commit()
	for dt in {p[0] for p in PROPERTY_SETTERS}:
		frappe.clear_cache(doctype=dt)


def before_uninstall():
	for doc_type, field_name, prop, _value, _ptype in PROPERTY_SETTERS:
		frappe.db.delete(
			"Property Setter",
			{"doc_type": doc_type, "field_name": field_name, "property": prop},
		)
	frappe.db.commit()
	for dt in {p[0] for p in PROPERTY_SETTERS}:
		frappe.clear_cache(doctype=dt)
