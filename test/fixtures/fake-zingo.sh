#!/bin/sh
while IFS= read -r line; do
  case "$line" in
    ping) echo '{"ok":true}' ;;
    quit) exit 0 ;;
  esac
done
