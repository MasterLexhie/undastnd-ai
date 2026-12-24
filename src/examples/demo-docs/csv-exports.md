## CSV Export Limits
Dashboard CSV exports support up to 10,000 rows synchronously. Exports over 10,000 rows may fail with a 504 Request timed out error.

## Large Export Workaround
For reports with more than 10,000 rows, switch to Async Export in the export modal. The file will be generated in the background and emailed to the user when ready.