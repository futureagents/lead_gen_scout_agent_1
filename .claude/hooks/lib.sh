#!/bin/bash
# Shared helper for the hook scripts. Reads one field from the hook's JSON input.
# Uses jq when it is installed, otherwise Node (always present in a Next.js project).

# json_get '<json>' '<dotted.path>'  ->  prints the value, or nothing when it is missing
json_get() {
  local json="$1" path="$2"
  if command -v jq >/dev/null 2>&1; then
    printf '%s' "$json" | jq -r ".${path} // empty" 2>/dev/null
  elif command -v node >/dev/null 2>&1; then
    printf '%s' "$json" | node -e '
      let s = "";
      process.stdin.on("data", (d) => (s += d));
      process.stdin.on("end", () => {
        try {
          let v = JSON.parse(s);
          for (const k of process.argv[1].split(".")) v = v == null ? undefined : v[k];
          if (v !== undefined && v !== null && v !== false) process.stdout.write(String(v));
        } catch {}
      });
    ' "$path" 2>/dev/null
  fi
}
