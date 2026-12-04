# Sentinel AI progress

- Initialized the independent repository in `Sentinel AI` and pushed the foundation to the authorized GitHub remote.
- Implemented the local console, authenticated application monitoring, bounded training, investigation, reporting and startup launcher.
- Acquired only the two UNSW-NB15 CSV partitions from a pinned mirror after the official SharePoint endpoint returned HTTP 403. Verified downloaded size and recorded SHA-256. Reviewed CIC-IDS2017 access and acquired LogHub’s bounded Apache sample for schema and severity analysis.
- Corrected UNSW partition roles and checked schema, hashes, labels, duplicates and overlap. The validation-selected Random Forest achieved 87.19% F1 and 35.44% false-positive rate on the full published evaluation partition.
- Trained and registered independent application experiments using 116,000 fictional events across fit, validation, and evaluation. The demo uses validation-selected Extra Trees for LifeOS and AutoSphere and a hybrid detector for Portfolio.
- Added live telemetry, structured imports, scoped downloads, exact-time filtering, saved views, alert assignment, bulk acknowledgment, notification policy, scheduled cleanup, incident PDFs, and model distribution warnings.
- Expanded ML Studio with measured curves, comparison bars, thresholds, false negatives, and feature distributions. Updated the desktop and mobile evidence and verified the Windows launcher and a PostgreSQL ingestion sample.
- Verification, actual evaluations, and itemized limitations are maintained in [the final report](docs/FINAL_REPORT.md).
