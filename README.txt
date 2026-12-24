UNIFIED BILLING SYSTEM

REQUIREMENTS
- Python 3.10 or newer
- No MySQL server is needed to run the application with app.py


SETUP (open a terminal in this folder)
1. python -m pip install -r requirements.txt
2. python app.py 

OPEN THE APPLICATION
The last line of app.py should be:
    run_simple("0.0.0.0", 8080, application, threaded=True)

- Same computer:      http://127.0.0.1:8080
- Phone, same Wi-Fi:  http://<computer-IP>:8080   (run ipconfig to find the IPv4 address)
  If it does not open, allow Python through the firewall.

LOGIN
Username: admin
Password: admin123

FOLDERS
templates/  HTML pages
static/     CSS, JavaScript, images
backend/    Python code and databases

STOP THE APPLICATION
Press Ctrl+C in the terminal.
