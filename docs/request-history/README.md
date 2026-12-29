# Find a request

Open [Requests](https://imagine-art.github.io/OpenFal/#requests) directly, through **Details** on a saved picture or from the request link in [Assets](../asset-library/README.md). The list covers only this browser.

- Search by request ID, endpoint, model or prompt. Filter by date, provider and status. The totals and **Export JSON** use every matching page. Exports can contain prompts. Estimates use manual rates. An unpriced run has no recorded rate.
- Open a row for its recorded progress, input and saved picture. The address opens the same record after a reload. Press Escape or **Close** to return to the list.
- **Open in Playground** restores supported inputs for review. Attach any missing reference before starting a new run. **Recover in Queue** checks a supported request ID. Pending work can be cancelled from Queue with confirmation. A cancellation request can arrive after work has finished.
- **Advanced** shows the local record. **Delete log** removes this browser's record and changes local totals. It leaves the saved picture and provider job alone.

| State | 1440 px | 390 px |
| --- | --- | --- |
| Request history | [Table](history-1440.jpg) | [Cards](history-390.jpg) |
| Linked picture and recorded events | [Right drawer](details-1440.jpg) | [Phone sheet](details-390.jpg) |

## Local storage

[Dexie](https://github.com/dexie/Dexie.js) follows changes to the browser's records. [Lit](https://github.com/lit/lit) renders the responsive controls. See [Recover a request](../history/README.md#recover-a-request) for tracking a job after a disconnect.
