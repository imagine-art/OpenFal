# Access keys

```bash
OPENFAL_API_KEYS="$(openssl rand -hex 24)" npm start
```

With the variable unset, nothing changes. With one or more comma-separated keys (at least 16 characters each), every request needs one:

- Programs send `Authorization: Bearer <key>`.
- Browsers sign in at `/login`. The cookie lasts seven days or until the server restarts.

Every key has the same access, including to all jobs and files. The server speaks plain HTTP, so to reach it from another machine put it behind an HTTPS proxy or an SSH tunnel. There is no rate limit on wrong keys, so use long random ones.
