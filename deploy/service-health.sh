read_service_endpoint() {
  service_env="$(systemctl show --property=Environment --value smart-dmx.service)"
  scheme=http port=8080 bind_address=127.0.0.1 listen_address=127.0.0.1
  if [[ "$service_env" == *DMX_TLS_CERT=* && "$service_env" == *DMX_TLS_KEY=* ]]; then scheme=https; fi
  if [[ "$service_env" =~ (^|[[:space:]])DMX_PORT=([0-9]+)($|[[:space:]]) ]]; then port="${BASH_REMATCH[2]}"; fi
  if [[ "$service_env" =~ (^|[[:space:]])DMX_HOST=([^[:space:]]+)($|[[:space:]]) ]]; then
    listen_address="${BASH_REMATCH[2]}"
    case "$listen_address" in
      '0.0.0.0') ;;
      '::') bind_address='::1' ;;
      *) bind_address="$listen_address" ;;
    esac
  fi
}

wait_service_health() {
  read_service_endpoint
  for attempt in {1..20}; do
    if "$1" -e '
      const [protocol,hostname,port]=process.argv.slice(1)
      const req=require(protocol).get({hostname,port,path:"/health",timeout:700,rejectUnauthorized:false},res=>{
        res.resume()
        res.on("end",()=>process.exit(res.statusCode===200?0:1))
      })
      req.on("timeout",()=>req.destroy())
      req.on("error",()=>process.exit(1))
    ' "$scheme" "$bind_address" "$port"; then return 0; fi
    sleep .5
  done
  return 1
}
