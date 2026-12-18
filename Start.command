#!/bin/zsh
set -e
cd -- "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then
  if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
    source "$HOME/.nvm/nvm.sh"
  fi
fi
if ! command -v node >/dev/null; then
  print "Bitte Node.js ab Version 24 installieren."
  exit 1
fi
[[ -d node_modules ]] || npm install
# Always build, so a stale build after an update is never served.
npm run build
export REPLENS_HOST=127.0.0.1 REPLENS_DATA=./data
url="http://127.0.0.1:${REPLENS_PORT:-4318}"
node server/index.js &
server=$!
trap 'kill $server 2>/dev/null' INT TERM
# Open the browser once the server answers; stop waiting if it ended with an error.
for i in {1..50}; do
  kill -0 $server 2>/dev/null || break
  if curl -fs "$url/api/health" >/dev/null; then
    open "$url" || print "Bitte $url im Browser öffnen."
    break
  fi
  sleep 0.2
done
wait $server
