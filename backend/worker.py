from apscheduler.schedulers.blocking import BlockingScheduler
from app import run_all_checks

scheduler = BlockingScheduler()

scheduler.add_job(
    func=run_all_checks,
    trigger="interval",
    seconds=60,
    id="website_monitoring",
    max_instances=1,
    coalesce=True
)

print("[CloudPulse Worker] Monitoring service started.")

try:
    run_all_checks()

    scheduler.start()

except (KeyboardInterrupt, SystemExit):
    scheduler.shutdown()
    print("[CloudPulse Worker] Monitoring service stopped.")