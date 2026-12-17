app_name = "green_erpnext_last_price"
app_title = "Green ERPNext Last Price"
app_publisher = "Green Digitize"
app_description = "Customer-wise last selling price and supplier-wise last purchase price for ERPNext"
app_email = "greendigitize@gmail.com"
app_license = "MIT"
required_apps = ["erpnext"]

# Loaded once on desk; registers handlers for selling and buying documents.
app_include_js = ["/assets/green_erpnext_last_price/js/green_erpnext_last_price.js"]

after_install = "green_erpnext_last_price.install.after_install"
after_migrate = "green_erpnext_last_price.install.after_install"
before_uninstall = "green_erpnext_last_price.install.before_uninstall"
