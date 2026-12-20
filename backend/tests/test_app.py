import sys
from pathlib import Path

# Add the backend directory to Python's import path
BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

import pytest
import app as cloudpulse_app
from app import app


# ---------------- TEST FIXTURES ----------------

@pytest.fixture
def client():
    app.config["TESTING"] = True

    with app.test_client() as client:
        yield client


class FakeDatabase:
    """In-memory database substitute for alert-state tests."""

    def __init__(self):
        self.states = {}
        self.alert_history = []
        self.next_alert_id = 1


class FakeCursor:
    def __init__(self, database):
        self.database = database
        self.result = None

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return False

    def execute(self, query, params=None):
        query = " ".join(query.split())

        if query.startswith("INSERT INTO monitor_alert_state"):
            monitor_id = params[0]

            self.database.states.setdefault(
                monitor_id,
                {
                    "consecutive_failures": 0,
                    "is_down": False
                }
            )

        elif query.startswith("SELECT consecutive_failures"):
            monitor_id = params[0]
            self.result = self.database.states.get(monitor_id)

        elif query.startswith("UPDATE monitor_alert_state"):
            failures, is_down, monitor_id = params

            self.database.states[monitor_id] = {
                "consecutive_failures": failures,
                "is_down": is_down
            }

        elif query.startswith("INSERT INTO alert_history"):
            monitor_id, event_type, message = params

            alert_id = self.database.next_alert_id
            self.database.next_alert_id += 1

            self.database.alert_history.append({
        "id": alert_id,
        "monitor_id": monitor_id,
        "event_type": event_type,
        "message": message
    })

            self.result = {"id": alert_id}

    def fetchone(self):
        return self.result


class FakeConnection:
    def __init__(self, database):
        self.database = database

    def cursor(self, **kwargs):
        return FakeCursor(self.database)

    def commit(self):
        pass

    def rollback(self):
        pass

    def close(self):
        pass


@pytest.fixture
def fake_database(monkeypatch):
    database = FakeDatabase()

    monkeypatch.setattr(
        cloudpulse_app,
        "get_db_connection",
        lambda: FakeConnection(database)
    )

    return database


def make_result(status):
    return {
        "monitor_id": 1,
        "name": "Google",
        "url": "https://www.google.com",
        "status": status
    }


# ---------------- EXISTING API TESTS ----------------

def test_home_endpoint(client):
    response = client.get("/")

    assert response.status_code == 200
    assert response.json["status"] == "running"


def test_health_endpoint(client):
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json["status"] == "healthy"
    assert response.json["service"] == "cloudpulse-api"


# ---------------- ALERT STATE TESTS ----------------

def test_first_failure_does_not_trigger_alert(fake_database):
    event = cloudpulse_app.evaluate_alert_state(
        make_result("down")
    )

    assert event is None
    assert fake_database.states[1]["consecutive_failures"] == 1
    assert fake_database.states[1]["is_down"] is False
    assert len(fake_database.alert_history) == 0


def test_second_failure_triggers_down_alert(fake_database):
    cloudpulse_app.evaluate_alert_state(make_result("down"))

    event = cloudpulse_app.evaluate_alert_state(make_result("down"))

    assert event["event_type"] == "DOWN"
    assert fake_database.states[1]["consecutive_failures"] == 2
    assert fake_database.states[1]["is_down"] is True
    assert len(fake_database.alert_history) == 1


def test_repeated_failures_do_not_create_duplicate_alerts(fake_database):
    cloudpulse_app.evaluate_alert_state(make_result("down"))
    cloudpulse_app.evaluate_alert_state(make_result("down"))
    event = cloudpulse_app.evaluate_alert_state(make_result("down"))

    assert event is None
    assert fake_database.states[1]["consecutive_failures"] == 3
    assert len(fake_database.alert_history) == 1


def test_recovery_triggers_recovery_event(fake_database):
    cloudpulse_app.evaluate_alert_state(make_result("down"))
    cloudpulse_app.evaluate_alert_state(make_result("down"))

    event = cloudpulse_app.evaluate_alert_state(make_result("up"))

    assert event["event_type"] == "RECOVERY"
    assert fake_database.states[1]["consecutive_failures"] == 0
    assert fake_database.states[1]["is_down"] is False
    assert len(fake_database.alert_history) == 2
    assert fake_database.alert_history[1]["event_type"] == "RECOVERY"