# Unified Billing System — developer application

This version contains only the existing students' HTML, CSS, JavaScript,
Flask backend and MySQL schema, with dependency and run instructions. There
are no Docker, DevOps, test, logo or other image files in the package.

## Project structure

```
UBS_Developer/
├── app.py
├── database.sql
├── requirements.txt
├── README.md
├── templates/       All 25 original HTML pages, directly in this folder
└── static/
    ├── style.css    One common stylesheet
    └── app.js       One common JavaScript file
```

Existing screens are retained, with their original styles. Logo images and
default profile-image files are removed. The existing profile-photo upload
still works and a neutral placeholder appears when no photo has been uploaded.
There are no new student business use cases.

## Run locally (Windows / VS Code / terminal)

1. Install Python 3.12 and MySQL Server (8.0 or 8.4). Start the local MySQL
   service. MySQL Workbench is optional.
2. Extract the ZIP and open the terminal in the directory containing app.py.
3. Install dependencies once:

```powershell
python -m pip install -r requirements.txt
```

4. Start the application:

```powershell
python app.py
```

On the first run the terminal will ask for your **local MySQL username**,
**port** (default 3306) and **password**. Use the same credentials as your
local MySQL connection. Password input is hidden while typing. app.py then
creates the `ubs_dev` MySQL database and its tables using database.sql.
Use a local MySQL account permitted to CREATE the schema and tables and
SELECT/INSERT/UPDATE/DELETE its rows (e.g. local root for classroom testing).
There is no requirement to manually run database.sql or set environment
variables. It is safe to execute the idempotent schema again; it does not
drop or overwrite records. It targets only ubs_dev, not the earlier ubs
database.

If there is no administrator, the terminal asks you to choose a local
administrator password (16–128 characters), then confirm it.
The initial login username is **admin**, with the password you choose.
New users created through Create User Account may choose passwords of at least
6 characters in local development. Production requires at least 12 characters;
the initial administrator requirement remains 16–128 characters.
New user passwords must also include at least one uppercase ASCII letter,
two digits and two ASCII punctuation characters (e.g. @ and #). Existing
passwords and the initial administrator setup are unchanged.
There is no shared default password.

Open **http://127.0.0.1:8080/** in your browser, or **http://192.168.1.53:8080/** on the private network (when that is the server IP).

Subsequent launches use the same local configuration and database:

```powershell
python app.py
```

Local credentials and a random Flask signing key are saved only on your
computer in your user-profile file `.ubs-developer.json`; they are not in
this ZIP or your project source. This local file contains sensitive values:
keep the user profile private, restrict access, and never commit or share it.
On POSIX it is written with permissions 0600; on Windows use a private
Windows user account and its restricted profile permissions. The local
password is not encrypted at rest by this small development launcher.

To change the MySQL connection:

```powershell
python app.py --configure-local
```

To choose/reset your local administrator password, without deleting data:

```powershell
python app.py --reset-local-admin
```

After resetting, use python app.py again. If port 3306 is different, enter
the actual MySQL port when asked. If mysql-connector/flask cannot be imported,
install requirements with the same Python interpreter used to start app.py.
If the port 8080 is already occupied, stop the other service first.

## Four sprint scope (actual supplied student project)

| Sprint | Existing functions | HTML files |
|---|---|---|
| 1 | Login/logout, user creation, role assignment and supporting screens | index, logout, logout_success, create_user, user_success, assign_role, role_success, forgot_password, dashboard |
| 2 | Customer creation, update, search and activation/status | sprint2, create_customer, update_customer, search_customer, deactivate_customer |
| 3 | Subscription, pricing, usage entry, saved usage, history and charge calculation | subscription, pricing, enter_usage, saved_usage, usage_history, usage_charges |
| 4 | Generate invoice, invoice summary, invoice history, record payment, payment status | generate_invoice, invoice_summary, invoice_history, payment, payment_status |

The table omits the .html extensions for readability. All pages are directly
under templates. The original use-case screens share the same CSS, JS,
backend and MySQL records. The MySQL schema includes the existing business
tables plus internal session and login-limit tables; no new business screen.
The previous isolated sample records are not migrated; ubs_dev starts empty.
The original email-reset demo and manually entered usage-rate workflow remain as before.

## Printing and saved roles

- **Invoices → Generate Invoice:** generate and save an invoice, then use Print in the saved invoices table.
- **Invoices → Invoice History:** use Print on a saved record. Filters still work, and the page uses the same light UBS colours.
- **Invoices → Invoice Summary:** enter customer and product values, calculate or click Print Invoice. The server calculates the amounts, and the print layout includes customer details, invoice date, invoice number, product lines and the total. This is a draft calculation; it does not change or create a saved invoice. Use the saved-invoice print action for the actual persisted record.
- The print dialog allows printing to a physical printer or Save as PDF. Turn off the browser's Headers and footers option for a clean document.
- **User Access → Roles & Permissions:** scroll to Saved Roles and Permissions to see the current values from MySQL. Select Edit to load the saved role and permissions back into the assignment form, then Save Role and Permissions. Administrator access is unrestricted by individual permission selections. This page is restricted to administrators.
- No database migration or new tables are required. Existing ubs_dev data remains unchanged.

## Handover to DevOps

This package is application source only. python app.py listens on 0.0.0.0:8080 for private-network development and is not intended for public hosting. It trusts localhost, 127.0.0.1 and 192.168.1.53. If the local IP changes, update the DIRECT_LOCAL hosts list. Keep the port restricted to the private development network.
The deployment team can import the Flask application as app:app and configure
its production environment with UBS_MODE=production, UBS_SECRET_KEY,
UBS_TRUSTED_HOSTS and UBS_DB_* settings (or external secret-file values).
They must provision the supplied schema using an authorized provisioning
account, initialize the administrator through Flask's init-admin command,
use a restricted runtime database account and select a production server
and HTTPS setup. The source does not contain deployment-specific files or
credentials. Do not use the developer root connection in a hosted setting.

## Verification at handover

The flat template paths, Jinja rendering, page/action references, shared styles/scripts, Python and JavaScript syntax, and print/role logic were checked offline. No Test or DevOps files are delivered. This environment did not contain a live MySQL server or a usable browser binary; verify live database connectivity and the print preview locally.
