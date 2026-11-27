from flask import Flask, jsonify, request
from flask_cors import CORS

app = Flask(__name__)

CORS(app)

# Temporary in-memory storage.
# We'll replace this with PostgreSQL later.
monitors = [
    {
        "id": 1,
        "name": "Google",
        "url": "https://www.google.com",
        "status": "unknown"
    },
    {
        "id": 2,
        "name": "GitHub",
        "url": "https://github.com",
        "status": "unknown"
    }
]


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


@app.route("/api/monitors", methods=["GET"])
def get_monitors():
    return jsonify({
        "total_monitors": len(monitors),
        "monitors": monitors
    })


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

    monitor = {
        "id": max((m["id"] for m in monitors), default=0) + 1,
        "name": name.strip(),
        "url": url.strip(),
        "status": "unknown"
    }

    monitors.append(monitor)

    return jsonify({
        "message": "Monitor created successfully",
        "monitor": monitor
    }), 201

@app.route("/api/monitors/<int:monitor_id>", methods=["DELETE"])
def delete_monitor(monitor_id):

    global monitors

    monitor = next(
        (m for m in monitors if m["id"] == monitor_id),
        None
    )

    if monitor is None:
        return jsonify({
            "error": "Monitor not found"
        }), 404

    monitors = [
        m for m in monitors
        if m["id"] != monitor_id
    ]

    return jsonify({
        "message": "Monitor deleted successfully"
    }), 200
if __name__ == "__main__":
    app.run(
        host="127.0.0.1",
        port=5000,
        debug=True
    )