# Your own programs as models

Run a local model, such as a Python script on your GPU, through the OpenFal queue. Describe it in `openfal.commands.json` in the `apps/job-server` folder (or point `OPENFAL_COMMANDS` at another file):

```bash
OPENFAL_COMMANDS=modules/commands/example/commands.json npm start
```

See [the example](example/commands.json).

- `command` is a program followed by its arguments. It runs without a shell, in the folder that holds the config file.
- `{input.name}` is replaced by the input's value. For a `file` input it is the path of a temporary file.
- `{out}` is a folder. Files the program writes directly into it become the job's results. If there are none, whatever it printed is returned as `text`.
- An argument whose input was not given is left out, so write optional flags as one argument: `--seed={input.seed}`.
- A value that starts with `-` is refused where it would begin an argument.
- `timeoutSeconds` stops a program that runs too long, after an hour by default.
- `"lane": "gpu"` gives slow programs their own queue. Programs with the same lane name run one at a time, separately from `OPENFAL_CONCURRENCY`, so a long render does not delay quick jobs. Use one lane for programs that share a GPU.

Anyone who can reach the server can run these programs with their own inputs, so only configure programs you are comfortable exposing, and treat the inputs as untrusted inside them.
