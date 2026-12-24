# Unified-Billing-System
UBS Full Stack Development Project

## About the project
Unified Billing System (UBS) is a web application for managing billing work from one dashboard. It is built with Python (Flask), HTML, CSS and JavaScript.

## Modules
| Module | Purpose |

| Customers | Add, search and update customers and their status |
| User Access | Create users and assign roles |
| Subscriptions | Manage customer subscriptions |
| Pricing | Manage pricing |
| Usage | Enter usage, view history and usage charges |
| Invoices | Generate invoices and view invoice history |
| Payments | Record and manage payments |

## Technology
- **Frontend:** HTML, CSS, JavaScript
- **Backend:** Python, Flask
- **Data storage:** SQLite and browser storage in parts of the app; 

## Requirements
- Python 3.10 or newer
- Flask
- A web browser
- No MySQL server is needed to run the application with `app.py`

## Setup
Open a terminal in this folder and run:

```bash
python -m pip install -r requirements.txt
python app.py
```

## Open the application
The last line of `app.py` should be:

```python
    run_simple("0.0.0.0", 8080, application, threaded=True)
```

| Device | Address |
|---|---|
| Same computer | `http://127.0.0.1:8080` |
| Phone on the same Wi-Fi | `http://<computer-IP>:8080` |

To find the computer's IP on Windows, run `ipconfig` and use the IPv4 address. If the phone cannot connect, allow Python through the firewall.

## Login
- **Username:** `admin`
- **Password:** `admin123`

## Folders
| Folder | Contents |
|---|---|
| `templates/` | HTML pages |
| `static/` | CSS, JavaScript, images |
| `backend/` | Python code and databases |

## Stop the application
Press `Ctrl+C` in the terminal.

