# CloudPulse — Website Monitoring SaaS (Frontend milestone)

This is the first milestone of the CloudPulse learning project. It contains a responsive HTML/CSS/JavaScript dashboard with demo data.

## Run locally

1. Extract the ZIP.
2. Open the `cloudpulse` folder in VS Code.
3. Open `frontend/index.html` in your browser, or use the VS Code Live Server extension.
4. Internet access is needed for Google Fonts and the Chart.js CDN chart. The rest of the layout is local.

## Current functionality

- Responsive monitoring dashboard layout.
- Summary metrics and response-time chart.
- Search and status filtering for monitors.
- Add monitor dialog with URL validation.
- Remove monitors.
- Demo monitors persist in browser `localStorage`.

## Important limitations

This is a frontend-only prototype. It does not make real health checks, authenticate users, or store data in PostgreSQL. Added monitors are saved in this browser only. Sample status, uptime and response-time values are illustrative. We will implement real checks in the Flask backend and worker, then connect the dashboard to the API.

## Next milestone

Build the Flask REST API and PostgreSQL data model for users, monitors, check results, and incidents.
