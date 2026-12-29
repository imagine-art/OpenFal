# Workflows

[Open Workflows in the studio](https://imagine-art.github.io/OpenFal/#workflows) · [All tools](README.md)

Create square and vertical versions of one image in the browser.

1. Under **Open workflow**, choose **Campaign sizes**. Edit the prompt and select **Run workflow**.
2. Follow the two branches. **Crop** makes a square image and **Extend** makes a 9:16 version. Download each output or select **Keep in Assets**.
3. Change the crop setting and select **Run changes** to reuse unchanged steps in this session.
4. Choose **Save** to reopen the workflow in this browser. **Versions** lets you [save a reusable form](../workflow-versions.md).

**Export** saves the graph and settings as JSON. **Save ZIP** includes reference pictures and current outputs. Use **Import** to open either format. Check the prompt and pictures before sharing a ZIP.

Find another starting point in [Workflow templates](templates.md).

## Review an execution

After a run finishes, stops or needs attention, choose **Download run report** to save a JSON summary of its scheduler steps in execution order, their final states and measured elapsed milliseconds where available. Reused results have zero processing time if they were not started. The report is local, contains no prompts, model settings, provider error messages, pictures or credentials, and is cleared from the view when the board changes or you start another run.
