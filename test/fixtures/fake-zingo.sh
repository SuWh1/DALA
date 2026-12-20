#!/bin/sh
while IFS= read -r line; do
  case "$line" in
    ping) echo '{"ok":true}' ;;
    pid) echo "{\"pid\":$$}" ;;
    messages) echo '{"value_transfers":[]}' ;;
    "sync status") echo '{"percentage_total_blocks_scanned":100}' ;;
    quit) exit 0 ;;
  esac
done
