set -eu
cd buzzinbeats-next
for name in NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_ANON_KEY
do
  if [ -z "${!name:-}" ] && ! grep -qs "^$name=." .env.local
  then
    echo "Missing $name. Add it at https://github.com/settings/codespaces and restart."
  fi
done
nohup npm run dev -- --hostname 0.0.0.0 --port 3000 >/tmp/buzzinbeats.log 2>&1 </dev/null &
