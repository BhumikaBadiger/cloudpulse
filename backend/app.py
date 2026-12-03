import os
import time
import requests


from datetime import datetime
from apscheduler.schedulers.background import BackgroundScheduler

import psycopg2
from psycopg2.extras import RealDictCursor

from flask import Flask, jsonify, request
from flask_cors import CORS
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)
CORS(app)


# ---------------- DATABASE CONNECTION ----------------

def get_db_connection():
    return psycopg2.connect(
        host=os.getenv("DB_HOST", "localhost"),
        port=os.getenv("DB_PORT", "5432"),
        database=os.getenv("DB_NAME", "cloudpulse"),
        user=os.getenv("DB_USER", "cloudpulse_user"),
        password=os.getenv("DB_PASSWORD")
    )


# ---------------- DATABASE INITIALIZATION ----------------


def init_db():
    conn = get_db_connection()

    try:
        with conn.cursor() as cursor:

            # Create monitors table
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS monitors (
                    id SERIAL PRIMARY KEY,
                    name VARCHAR(255) NOT NULL,
                    url TEXT NOT NULL,
                    status VARCHAR(50) NOT NULL DEFAULT 'unknown',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    response_time FLOAT,
                    last_checked TIMESTAMP
                )
            """)

            # Support existing databases
            cursor.execute("""
                ALTER TABLE monitors
                ADD COLUMN IF NOT EXISTS response_time FLOAT
            """)

            cursor.execute("""
                ALTER TABLE monitors
                ADD COLUMN IF NOT EXISTS last_checked TIMESTAMP
            """)

            # Create monitoring history table
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS check_history (
                    id SERIAL PRIMARY KEY,
                    monitor_id INTEGER REFERENCES monitors(id)
                        ON DELETE CASCADE,
                    status VARCHAR(20) NOT NULL,
                    response_time FLOAT,
                    status_code INTEGER,
                    checked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """)

        conn.commit()

    finally:
        conn.close()


# Initialize database unless explicitly skipped during tests
if os.getenv("SKIP_DB_INIT") != "1":
    init_db()


# ---------------- WEBSITE HEALTH CHECK ----------------

def check_website(monitor_id):

    conn = get_db_connection()

    try:
        with conn.cursor(cursor_factory=RealDictCursor) as cursor:

            cursor.execute(
                "SELECT id, name, url FROM monitors WHERE id = %s",
                (monitor_id,)
            )

            monitor = cursor.fetchone()

            if monitor is None:
                return None, 404

        url = monitor["url"]

        start_time = time.perf_counter()

        status = "down"
        response_time = None
        status_code = None

        try:
            response = requests.get(
                url,
                timeout=10,
                allow_redirects=True
            )

            response_time = round(
                (time.perf_counter() - start_time) * 1000,
                2
            )

            status_code = response.status_code

            if 200 <= status_code < 400:
                status = "up"

        except requests.RequestException:
            status = "down"

        with conn.cursor() as cursor:

            cursor.execute("""
                UPDATE monitors
                SET status = %s,
                    response_time = %s,
                    last_checked = CURRENT_TIMESTAMP
                WHERE id = %s
            """, (status, response_time, monitor_id))

            cursor.execute("""
                INSERT INTO check_history
                (monitor_id, status, response_time, status_code)
                VALUES (%s, %s, %s, %s)
            """, (
                monitor_id,
                status,
                response_time,
                status_code
            ))

        conn.commit()

        return {
            "monitor_id": monitor_id,
            "name": monitor["name"],
            "url": url,
            "status": status,
            "response_time": response_time,
            "status_code": status_code,
            "checked_at": datetime.now().isoformat()
        }, 200

    finally:
        conn.close()


# ---------------- AUTOMATIC MONITORING WORKER ----------------

def run_all_checks():

    print("\n[CloudPulse Worker] Starting monitoring cycle...")

    conn = get_db_connection()

    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT id FROM monitors ORDER BY id")
            monitor_ids = [row[0] for row in cursor.fetchall()]

    finally:
        conn.close()

    if not monitor_ids:
        print("[CloudPulse Worker] No monitors registered.")
        return

    print(f"[CloudPulse Worker] Checking {len(monitor_ids)} websites.")

    for monitor_id in monitor_ids:
        try:
            result, status_code = check_website(monitor_id)

            if result:
                print(
                    f"[CloudPulse Worker] "
                    f"{result['name']} | "
                    f"{result['status'].upper()} | "
                    f"{result['response_time']} ms"
                )

        except Exception as error:
            print(
                f"[CloudPulse Worker] "
                f"Error checking monitor {monitor_id}: {error}"
            )

    print("[CloudPulse Worker] Monitoring cycle completed.\n")
# ---------------- ROUTES ----------------

@app.route("/", methods=["GET"])
def home():
    return jsonify({
        "message": "Welcome to CloudPulse API",
        "status": "running"
    })


@app.route("/api/health", methods=["GET"])
def health_check():
    return jsonify({
        "status": "healthy",
        "service": "cloudpulse-api"
    })

# ---------------- DASHBOARD ANALYTICS ----------------

@app.route("/api/analytics", methods=["GET"])
def get_analytics():

    conn = get_db_connection()

    try:
        with conn.cursor(cursor_factory=RealDictCursor) as cursor:

            # Overall dashboard statistics
            cursor.execute("""
                SELECT
                    COUNT(*) AS total_monitors,
                    COUNT(*) FILTER (WHERE status = 'up') AS operational,
                    COUNT(*) FILTER (WHERE status = 'down') AS down,
                    COALESCE(
                        ROUND(AVG(response_time)::numeric, 2),
                        0
                    )::float AS avg_response
                FROM monitors
            """)

            summary = cursor.fetchone()

            # Individual website statistics
            cursor.execute("""
                SELECT
                    m.id,
                    m.name,
                    m.url,
                    m.status,
                    m.response_time,
                    m.last_checked,
                    COUNT(h.id) AS total_checks,
                    COUNT(h.id) FILTER (
                        WHERE h.status = 'up'
                    ) AS successful_checks
                FROM monitors m
                LEFT JOIN check_history h
                    ON m.id = h.monitor_id
                GROUP BY m.id
                ORDER BY m.id
            """)

            monitors_data = cursor.fetchall()
                        # Recent response-time history for the chart
            cursor.execute("""
                SELECT
                    m.name,
                    h.response_time,
                    h.checked_at
                FROM check_history h
                JOIN monitors m ON m.id = h.monitor_id
                WHERE h.response_time IS NOT NULL
                ORDER BY h.checked_at DESC
                LIMIT 50
            """)

            history = cursor.fetchall()

        return jsonify({
            "summary": dict(summary),
            "monitors": [dict(m) for m in monitors_data],
            "history": [dict(h) for h in reversed(history)]
        })

    finally:
        conn.close()


# ---------------- GET MONITORS ----------------

@app.route("/api/monitors", methods=["GET"])
def get_monitors():

    conn = get_db_connection()

    try:
        with conn.cursor(cursor_factory=RealDictCursor) as cursor:

            cursor.execute("""
                SELECT id, name, url, status,
                       response_time, last_checked
                FROM monitors
                ORDER BY id
""")

            monitors = cursor.fetchall()

        return jsonify({
            "total_monitors": len(monitors),
            "monitors": [dict(m) for m in monitors]
        })

    finally:
        conn.close()


# ---------------- ADD MONITOR ----------------

@app.route("/api/monitors", methods=["POST"])
def add_monitor():

    data = request.get_json(silent=True)

    if not data:
        return jsonify({
            "error": "Request body must contain valid JSON"
        }), 400

    name = data.get("name")
    url = data.get("url")

    if not isinstance(name, str) or not name.strip():
        return jsonify({
            "error": "A valid monitor name is required"
        }), 400

    if not isinstance(url, str) or not url.strip():
        return jsonify({
            "error": "A website URL is required"
        }), 400

    conn = get_db_connection()

    try:
        with conn.cursor(cursor_factory=RealDictCursor) as cursor:

            cursor.execute("""
                INSERT INTO monitors (name, url, status)
                VALUES (%s, %s, %s)
                RETURNING id, name, url, status
            """, (
                name.strip(),
                url.strip(),
                "unknown"
            ))

            monitor = cursor.fetchone()

        conn.commit()

        return jsonify({
            "message": "Monitor created successfully",
            "monitor": dict(monitor)
        }), 201

    finally:
        conn.close()


# ---------------- DELETE MONITOR ----------------

@app.route("/api/monitors/<int:monitor_id>", methods=["DELETE"])
def delete_monitor(monitor_id):

    conn = get_db_connection()

    try:
        with conn.cursor() as cursor:

            cursor.execute("""
                DELETE FROM monitors
                WHERE id = %s
                RETURNING id
            """, (monitor_id,))

            deleted = cursor.fetchone()

        conn.commit()

        if deleted is None:
            return jsonify({
                "error": "Monitor not found"
            }), 404

        return jsonify({
            "message": "Monitor deleted successfully"
        }), 200

    finally:
        conn.close()

@app.route("/api/monitors/<int:monitor_id>/check", methods=["POST"])
def run_monitor_check(monitor_id):

    result, status_code = check_website(monitor_id)

    if result is None:
        return jsonify({
            "error": "Monitor not found"
        }), status_code

    return jsonify({
        "message": "Website check completed",
        "result": result
    }), status_code


# ---------------- START APPLICATION AND SCHEDULER ----------------

if __name__ == "__main__":

    scheduler = BackgroundScheduler()

    scheduler.add_job(
        func=run_all_checks,
        trigger="interval",
        seconds=60,
        id="website_monitoring",
        max_instances=1,
        coalesce=True
    )

    scheduler.start()

    print("[CloudPulse] Automatic monitoring started.")
    print("[CloudPulse] Websites will be checked every 60 seconds.")

    try:
        app.run(
            host="127.0.0.1",
            port=5000,
            debug=True,
            use_reloader=False
        )

    finally:
        scheduler.shutdown(wait=False)
        print("[CloudPulse] Monitoring scheduler stopped.")